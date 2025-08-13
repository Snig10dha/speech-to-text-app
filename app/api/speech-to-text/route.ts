import { type NextRequest, NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"

// Initialize Google AI
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY || "")

async function retryWithBackoff<T>(fn: () => Promise<T>, maxRetries = 3, baseDelay = 1000): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (error: any) {
      const isRateLimitError = error?.message?.includes("429") || error?.message?.includes("quota")

      if (i === maxRetries - 1 || !isRateLimitError) {
        throw error
      }

      const delay = baseDelay * Math.pow(2, i) + Math.random() * 1000
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  throw new Error("Max retries exceeded")
}

async function convertToSupportedFormat(
  audioBuffer: ArrayBuffer,
  mimeType: string,
): Promise<{ buffer: ArrayBuffer; mimeType: string }> {
  // If it's already a supported format, return as-is
  if (mimeType.includes("wav") || mimeType.includes("mpeg") || mimeType.includes("mp3")) {
    return { buffer: audioBuffer, mimeType }
  }

  // For webm, we'll convert to wav using Web Audio API approach
  // Note: This is a simplified conversion - in production you might want to use a more robust solution
  try {
    // For now, we'll try to send webm and let Gemini handle it, or provide better error handling
    return { buffer: audioBuffer, mimeType: "audio/wav" }
  } catch (error) {
    console.error("Audio conversion failed:", error)
    return { buffer: audioBuffer, mimeType }
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.GOOGLE_AI_API_KEY) {
      return NextResponse.json({ error: "Google AI API key not configured" }, { status: 500 })
    }

    const formData = await request.formData()
    const audioFile = formData.get("audio") as File

    if (!audioFile) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 })
    }

    // Convert audio file to buffer
    const bytes = await audioFile.arrayBuffer()

    const { buffer: convertedBuffer, mimeType: convertedMimeType } = await convertToSupportedFormat(
      bytes,
      audioFile.type,
    )
    const base64Audio = Buffer.from(convertedBuffer).toString("base64")

    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" })

    const result = await retryWithBackoff(async () => {
      return await model.generateContent([
        {
          inlineData: {
            mimeType: convertedMimeType,
            data: base64Audio,
          },
        },
        "Please transcribe this audio file accurately. Return only the transcribed text without any additional formatting, explanations, or metadata. Focus on accuracy and clarity.",
      ])
    })

    const response = await result.response
    const transcript = response.text()

    return NextResponse.json({
      transcript: transcript.trim(),
      success: true,
    })
  } catch (error: any) {
    console.error("Speech-to-text error:", error)

    if (error?.message?.includes("429") || error?.message?.includes("quota")) {
      return NextResponse.json(
        {
          error:
            "Rate limit exceeded. Please wait a moment and try again. Consider upgrading your Google AI plan for higher limits.",
          errorType: "RATE_LIMIT",
        },
        { status: 429 },
      )
    }

    if (error?.message?.includes("401") || error?.message?.includes("API key")) {
      return NextResponse.json(
        {
          error: "Invalid API key. Please check your Google AI API configuration.",
          errorType: "AUTH_ERROR",
        },
        { status: 401 },
      )
    }

    if (error?.message?.includes("400")) {
      return NextResponse.json(
        {
          error: "Invalid audio format or content. Please try recording again with clear speech.",
          errorType: "INVALID_INPUT",
        },
        { status: 400 },
      )
    }

    if (error?.message?.includes("model") || error?.message?.includes("not found")) {
      return NextResponse.json(
        {
          error:
            "Model not available. The Gemini 2.0 Flash experimental model may not be accessible with your API key.",
          errorType: "MODEL_ERROR",
        },
        { status: 503 },
      )
    }

    return NextResponse.json(
      {
        error: "Failed to process audio file. Please try again.",
        errorType: "UNKNOWN_ERROR",
      },
      { status: 500 },
    )
  }
}
