"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Mic, MicOff, Volume2, Copy, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

export default function SpeechToTextPage() {
  const [isRecording, setIsRecording] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const { toast } = useToast()

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

      const options = { mimeType: "audio/webm" }

      // Check if WAV is supported, otherwise fall back to webm
      if (MediaRecorder.isTypeSupported("audio/wav")) {
        options.mimeType = "audio/wav"
      } else if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
        options.mimeType = "audio/webm;codecs=opus"
      }

      const mediaRecorder = new MediaRecorder(stream, options)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mediaRecorder.mimeType })
        setAudioBlob(blob)
        processAudio(blob)
        stream.getTracks().forEach((track) => track.stop())
      }

      mediaRecorder.start()
      setIsRecording(true)
      toast({
        title: "Recording started",
        description: "Speak clearly into your microphone",
      })
    } catch (error) {
      console.error("Error starting recording:", error)
      toast({
        title: "Recording failed",
        description: "Please check your microphone permissions",
        variant: "destructive",
      })
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    }
  }

  const processAudio = async (audioBlob: Blob) => {
    setIsProcessing(true)
    try {
      const formData = new FormData()
      const extension = audioBlob.type.includes("wav") ? "wav" : "webm"
      formData.append("audio", audioBlob, `recording.${extension}`)

      const response = await fetch("/api/speech-to-text", {
        method: "POST",
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) {
        if (data.errorType === "RATE_LIMIT") {
          toast({
            title: "Rate limit reached",
            description: "Please wait a moment before trying again. The free tier has usage limits.",
            variant: "destructive",
          })
        } else if (data.errorType === "AUTH_ERROR") {
          toast({
            title: "API Configuration Error",
            description: "Please check your Google AI API key configuration.",
            variant: "destructive",
          })
        } else if (data.errorType === "INVALID_INPUT") {
          toast({
            title: "Invalid audio format",
            description: "Please try recording again with a different microphone.",
            variant: "destructive",
          })
        } else {
          toast({
            title: "Transcription failed",
            description: data.error || "Please try recording again",
            variant: "destructive",
          })
        }
        return
      }

      setTranscript(data.transcript)
      toast({
        title: "Transcription complete",
        description: "Your speech has been converted to text",
      })
    } catch (error) {
      console.error("Error processing audio:", error)
      toast({
        title: "Network error",
        description: "Please check your connection and try again",
        variant: "destructive",
      })
    } finally {
      setIsProcessing(false)
    }
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(transcript)
      toast({
        title: "Copied to clipboard",
        description: "Transcript has been copied",
      })
    } catch (error) {
      toast({
        title: "Copy failed",
        description: "Please select and copy manually",
        variant: "destructive",
      })
    }
  }

  const clearTranscript = () => {
    setTranscript("")
    setAudioBlob(null)
  }

  const playAudio = () => {
    if (audioBlob) {
      const audio = new Audio(URL.createObjectURL(audioBlob))
      audio.play()
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-4xl font-bold text-gray-900">Speech to Text</h1>
          <p className="text-lg text-gray-600">Powered by Google Gemini AI for accurate transcription</p>
        </div>

        <Card className="shadow-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5" />
              Voice Recording
            </CardTitle>
            <CardDescription>Click the microphone to start recording your speech</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-center">
              <Button
                onClick={isRecording ? stopRecording : startRecording}
                disabled={isProcessing}
                size="lg"
                className={`w-32 h-32 rounded-full ${
                  isRecording ? "bg-red-500 hover:bg-red-600 animate-pulse" : "bg-blue-500 hover:bg-blue-600"
                }`}
              >
                {isRecording ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
              </Button>
            </div>

            <div className="text-center space-y-2">
              <Badge variant={isRecording ? "destructive" : "secondary"}>
                {isRecording ? "Recording..." : "Ready to record"}
              </Badge>
              {isProcessing && <Badge variant="outline">Processing audio...</Badge>}
            </div>
          </CardContent>
        </Card>

        {transcript && (
          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Transcription Result</span>
                <div className="flex gap-2">
                  {audioBlob && (
                    <Button onClick={playAudio} variant="outline" size="sm">
                      <Volume2 className="h-4 w-4" />
                    </Button>
                  )}
                  <Button onClick={copyToClipboard} variant="outline" size="sm">
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button onClick={clearTranscript} variant="outline" size="sm">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Your transcribed text will appear here..."
                className="min-h-32 text-base leading-relaxed"
              />
            </CardContent>
          </Card>
        )}

        <Card className="shadow-lg bg-blue-50 border-blue-200">
          <CardContent className="pt-6">
            <div className="grid md:grid-cols-3 gap-4 text-center">
              <div>
                <h3 className="font-semibold text-blue-900">High Accuracy</h3>
                <p className="text-sm text-blue-700">Google Gemini AI ensures precise transcription</p>
              </div>
              <div>
                <h3 className="font-semibold text-blue-900">Fast Processing</h3>
                <p className="text-sm text-blue-700">Optimized with Gemini Flash for quick results</p>
              </div>
              <div>
                <h3 className="font-semibold text-blue-900">Multi-language</h3>
                <p className="text-sm text-blue-700">Supports multiple languages and accents</p>
              </div>
            </div>
            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-800 text-center">
                <strong>Free Tier:</strong> Limited requests per minute. For heavy usage, consider upgrading your Google
                AI plan.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
