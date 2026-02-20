'use client'

import React, { useState, useCallback, useEffect, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  FiFilm,
  FiLink,
  FiDownload,
  FiPlay,
  FiX,
  FiChevronLeft,
  FiChevronRight,
  FiClipboard,
  FiClock,
  FiGrid,
  FiLayers,
  FiRefreshCw,
  FiArrowRight,
  FiCheck,
  FiAlertCircle,
  FiSearch,
  FiTrash2,
  FiInfo
} from 'react-icons/fi'

// ============================================================
// Constants
// ============================================================

const MANAGER_AGENT_ID = '6997dd986d697c9f3c2dacf6'

const GRADIENT_BG = 'linear-gradient(135deg, hsl(210 20% 97%) 0%, hsl(220 25% 95%) 35%, hsl(200 20% 96%) 70%, hsl(230 15% 97%) 100%)'

const PROGRESS_STEPS = [
  { label: 'Analyzing Video', desc: 'Reading video metadata and structure...' },
  { label: 'Detecting Slides', desc: 'Scanning frames for slide transitions...' },
  { label: 'Removing Duplicates', desc: 'Filtering duplicate and similar frames...' },
  { label: 'Organizing Deck', desc: 'Arranging slides and generating titles...' },
]

const STEP_TIMINGS = [0, 8000, 16000, 24000]

const CONTENT_TYPE_COLORS: Record<string, { bg: string; text: string; gradient: string }> = {
  'title': { bg: 'bg-slate-800', text: 'text-slate-100', gradient: 'from-slate-700 via-slate-800 to-slate-900' },
  'title slide': { bg: 'bg-slate-800', text: 'text-slate-100', gradient: 'from-slate-700 via-slate-800 to-slate-900' },
  'content': { bg: 'bg-blue-50', text: 'text-blue-900', gradient: 'from-blue-50 via-blue-100 to-blue-200' },
  'diagram': { bg: 'bg-emerald-50', text: 'text-emerald-900', gradient: 'from-emerald-50 via-emerald-100 to-emerald-200' },
  'chart': { bg: 'bg-amber-50', text: 'text-amber-900', gradient: 'from-amber-50 via-amber-100 to-amber-200' },
  'code': { bg: 'bg-gray-800', text: 'text-gray-100', gradient: 'from-gray-700 via-gray-800 to-gray-900' },
  'image': { bg: 'bg-purple-50', text: 'text-purple-900', gradient: 'from-purple-50 via-purple-100 to-purple-200' },
  'table': { bg: 'bg-sky-50', text: 'text-sky-900', gradient: 'from-sky-50 via-sky-100 to-sky-200' },
  'section': { bg: 'bg-indigo-100', text: 'text-indigo-900', gradient: 'from-indigo-100 via-indigo-200 to-indigo-300' },
  'summary': { bg: 'bg-rose-50', text: 'text-rose-900', gradient: 'from-rose-50 via-rose-100 to-rose-200' },
  'default': { bg: 'bg-slate-50', text: 'text-slate-900', gradient: 'from-slate-50 via-slate-100 to-slate-200' },
}

// ============================================================
// Types
// ============================================================

type AppState = 'input' | 'processing' | 'results' | 'error'

interface SlideData {
  slide_number: number
  title: string
  contextual_note: string
  section: string
  timestamp: string
  content_type: string
  layout_hint: string
}

interface SectionData {
  section_name: string
  section_number: number
}

interface ExtractionResult {
  presentation_title: string
  video_title: string
  video_duration: string
  total_slides: number
  sections: SectionData[]
  slides: SlideData[]
  table_of_contents: string
  extraction_summary: string
}

interface ArtifactFile {
  file_url: string
  name: string
  format_type: string
}

interface RecentExtraction {
  videoId: string
  videoTitle: string
  slideCount: number
  timestamp: string
  url: string
}

// ============================================================
// Utility Functions
// ============================================================

function extractVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/v\/)([a-zA-Z0-9_-]{11})/,
  ]
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }
  return null
}

function isValidYouTubeUrl(url: string): boolean {
  return extractVideoId(url) !== null
}

function getContentTypeStyle(contentType: string): { bg: string; text: string; gradient: string } {
  const lower = (contentType ?? '').toLowerCase()
  return CONTENT_TYPE_COLORS[lower] ?? CONTENT_TYPE_COLORS['default']
}

function getRecentExtractions(): RecentExtraction[] {
  if (typeof window === 'undefined') return []
  try {
    const stored = localStorage.getItem('slidesnap_recent')
    if (!stored) return []
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed.slice(0, 5) : []
  } catch {
    return []
  }
}

function saveRecentExtraction(extraction: RecentExtraction) {
  if (typeof window === 'undefined') return
  try {
    const existing = getRecentExtractions()
    const filtered = existing.filter((e) => e.videoId !== extraction.videoId)
    const updated = [extraction, ...filtered].slice(0, 5)
    localStorage.setItem('slidesnap_recent', JSON.stringify(updated))
  } catch {
    // ignore localStorage errors
  }
}

function clearRecentExtractions() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem('slidesnap_recent')
  } catch {
    // ignore
  }
}

function formatTimestamp(): string {
  const now = new Date()
  return now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ============================================================
// Markdown Renderer
// ============================================================

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ============================================================
// Sample Data
// ============================================================

const SAMPLE_RESULT: ExtractionResult = {
  presentation_title: 'Introduction to Machine Learning',
  video_title: 'Machine Learning Full Course - Learn ML in 3 Hours',
  video_duration: '3:12:45',
  total_slides: 8,
  sections: [
    { section_name: 'Introduction', section_number: 1 },
    { section_name: 'Supervised Learning', section_number: 2 },
    { section_name: 'Neural Networks', section_number: 3 },
    { section_name: 'Conclusion', section_number: 4 },
  ],
  slides: [
    { slide_number: 1, title: 'Introduction to Machine Learning', contextual_note: 'Opening title slide with course overview and presenter information', section: 'Introduction', timestamp: '0:00', content_type: 'title slide', layout_hint: 'centered' },
    { slide_number: 2, title: 'What is Machine Learning?', contextual_note: 'Definition of ML with key characteristics: pattern recognition, data-driven, iterative learning', section: 'Introduction', timestamp: '2:34', content_type: 'content', layout_hint: 'bullet-list' },
    { slide_number: 3, title: 'Types of Machine Learning', contextual_note: 'Breakdown of supervised, unsupervised, and reinforcement learning paradigms with examples', section: 'Introduction', timestamp: '8:12', content_type: 'diagram', layout_hint: 'three-column' },
    { slide_number: 4, title: 'Supervised Learning Overview', contextual_note: 'Section transition slide introducing supervised learning concepts', section: 'Supervised Learning', timestamp: '15:40', content_type: 'section', layout_hint: 'centered' },
    { slide_number: 5, title: 'Linear Regression Model', contextual_note: 'Mathematical formulation of linear regression with cost function visualization', section: 'Supervised Learning', timestamp: '22:15', content_type: 'chart', layout_hint: 'split-view' },
    { slide_number: 6, title: 'Decision Tree Classifier', contextual_note: 'Tree structure showing how decisions are made at each node with information gain', section: 'Supervised Learning', timestamp: '35:20', content_type: 'diagram', layout_hint: 'full-width' },
    { slide_number: 7, title: 'Neural Network Architecture', contextual_note: 'Multi-layer perceptron diagram with input, hidden, and output layers', section: 'Neural Networks', timestamp: '1:12:00', content_type: 'diagram', layout_hint: 'centered' },
    { slide_number: 8, title: 'Key Takeaways & Resources', contextual_note: 'Summary of main concepts covered with links to additional learning resources', section: 'Conclusion', timestamp: '2:58:30', content_type: 'summary', layout_hint: 'bullet-list' },
  ],
  table_of_contents: '1. Introduction\n  - What is Machine Learning?\n  - Types of Machine Learning\n2. Supervised Learning\n  - Linear Regression\n  - Decision Trees\n3. Neural Networks\n  - Architecture Deep Dive\n4. Conclusion & Resources',
  extraction_summary: 'Successfully extracted **8 unique slides** from a 3-hour machine learning course. The presentation covers fundamental ML concepts, supervised learning algorithms, and neural network architectures. Key topics include linear regression, decision trees, and multi-layer perceptrons.',
}

const SAMPLE_ARTIFACT_FILES: ArtifactFile[] = [
  { file_url: 'https://example.com/slides.pptx', name: 'Introduction_to_Machine_Learning.pptx', format_type: 'pptx' },
]

// ============================================================
// ErrorBoundary
// ============================================================

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ============================================================
// Sub-Components
// ============================================================

function Header() {
  return (
    <header className="fixed top-0 left-0 right-0 z-40 backdrop-blur-[16px] bg-white/75 border-b border-border">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
            <FiFilm className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground font-sans tracking-tight">SlideSnap</h1>
            <p className="text-xs text-muted-foreground -mt-0.5">YouTube Slide Extractor</p>
          </div>
        </div>
      </div>
    </header>
  )
}

function ProgressStepper({ currentStep }: { currentStep: number }) {
  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        {PROGRESS_STEPS.map((step, index) => {
          const isActive = index === currentStep
          const isComplete = index < currentStep
          return (
            <div key={index} className="flex flex-col items-center flex-1">
              <div className="flex items-center w-full">
                {index > 0 && (
                  <div className={`flex-1 h-0.5 transition-colors duration-500 ${isComplete ? 'bg-primary' : 'bg-border'}`} />
                )}
                <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-500 shrink-0 ${isComplete ? 'bg-primary text-primary-foreground' : isActive ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/25' : 'bg-muted text-muted-foreground'}`}>
                  {isComplete ? (
                    <FiCheck className="w-5 h-5" />
                  ) : (
                    <span className="text-sm font-semibold">{index + 1}</span>
                  )}
                </div>
                {index < PROGRESS_STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 transition-colors duration-500 ${isComplete ? 'bg-primary' : 'bg-border'}`} />
                )}
              </div>
              <span className={`text-xs mt-2 text-center transition-colors duration-300 ${isActive ? 'text-foreground font-semibold' : isComplete ? 'text-foreground' : 'text-muted-foreground'}`}>
                {step.label}
              </span>
            </div>
          )
        })}
      </div>
      <div className="text-center">
        <p className="text-sm text-muted-foreground">
          {currentStep < PROGRESS_STEPS.length ? PROGRESS_STEPS[currentStep].desc : 'Finalizing...'}
        </p>
      </div>
    </div>
  )
}

function SlideCard({
  slide,
  onClick,
}: {
  slide: SlideData
  onClick: () => void
}) {
  const style = getContentTypeStyle(slide?.content_type ?? '')
  return (
    <button
      onClick={onClick}
      className="group text-left w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
    >
      <Card className="overflow-hidden transition-all duration-300 hover:shadow-xl hover:scale-[1.02] cursor-pointer border border-border/60 backdrop-blur-[16px] bg-white/75">
        <div className={`relative aspect-[16/9] bg-gradient-to-br ${style.gradient} flex items-center justify-center p-6`}>
          <Badge className="absolute top-3 left-3 bg-primary text-primary-foreground text-xs font-bold">
            {slide?.slide_number ?? '?'}
          </Badge>
          <Badge variant="outline" className="absolute top-3 right-3 text-xs bg-white/80 backdrop-blur-sm">
            {slide?.timestamp ?? ''}
          </Badge>
          <h3 className={`text-center font-semibold text-sm sm:text-base leading-snug ${style.text} line-clamp-3`}>
            {slide?.title ?? 'Untitled Slide'}
          </h3>
        </div>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary" className="text-xs capitalize">
              {slide?.content_type ?? 'content'}
            </Badge>
            <span className="text-xs text-muted-foreground truncate max-w-[140px]">
              {slide?.section ?? ''}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-2 line-clamp-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            {slide?.contextual_note ?? ''}
          </p>
        </CardContent>
      </Card>
    </button>
  )
}

function SlideLightbox({
  slides,
  currentIndex,
  onClose,
  onPrev,
  onNext,
}: {
  slides: SlideData[]
  currentIndex: number
  onClose: () => void
  onPrev: () => void
  onNext: () => void
}) {
  const safeSlides = Array.isArray(slides) ? slides : []
  const slide = safeSlides[currentIndex]
  if (!slide) return null
  const style = getContentTypeStyle(slide?.content_type ?? '')

  return (
    <Dialog open={true} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-3xl w-[95vw] p-0 overflow-hidden">
        <DialogHeader className="p-6 pb-0">
          <DialogTitle className="flex items-center gap-3">
            <Badge className="bg-primary text-primary-foreground text-sm">
              Slide {slide?.slide_number ?? currentIndex + 1}
            </Badge>
            <span className="text-lg font-semibold">{slide?.title ?? 'Untitled'}</span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Slide {slide?.slide_number ?? currentIndex + 1} details and preview
          </DialogDescription>
        </DialogHeader>
        <div className="px-6">
          <div className={`relative aspect-[16/9] rounded-xl bg-gradient-to-br ${style.gradient} flex items-center justify-center p-8`}>
            <h2 className={`text-center font-bold text-xl sm:text-2xl leading-snug ${style.text}`}>
              {slide?.title ?? 'Untitled Slide'}
            </h2>
            <Badge variant="outline" className="absolute bottom-4 right-4 bg-white/80 backdrop-blur-sm text-xs">
              {slide?.timestamp ?? ''}
            </Badge>
          </div>
        </div>
        <div className="p-6 pt-4 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className="capitalize">{slide?.content_type ?? 'content'}</Badge>
            <Badge variant="outline">{slide?.section ?? ''}</Badge>
            {slide?.layout_hint && <Badge variant="outline" className="capitalize">{slide.layout_hint}</Badge>}
          </div>
          {slide?.contextual_note && (
            <div className="p-4 rounded-lg bg-muted/50">
              <p className="text-sm text-muted-foreground flex items-start gap-2">
                <FiInfo className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{slide.contextual_note}</span>
              </p>
            </div>
          )}
          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" size="sm" onClick={onPrev} disabled={currentIndex === 0}>
              <FiChevronLeft className="w-4 h-4 mr-1" /> Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              {currentIndex + 1} of {safeSlides.length}
            </span>
            <Button variant="outline" size="sm" onClick={onNext} disabled={currentIndex >= safeSlides.length - 1}>
              Next <FiChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AgentInfoSection({ activeAgentId }: { activeAgentId: string | null }) {
  return (
    <Card className="backdrop-blur-[16px] bg-white/75 border-border/60">
      <CardContent className="p-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Powered By</p>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${activeAgentId === MANAGER_AGENT_ID ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/30'}`} />
              <span className="text-sm font-medium text-foreground">Slide Extraction Coordinator</span>
            </div>
            <Badge variant="outline" className="text-xs">Manager</Badge>
          </div>
          <div className="pl-4 border-l-2 border-border ml-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />
              <span className="text-xs text-muted-foreground">Video Analysis Agent</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />
              <span className="text-xs text-muted-foreground">Slide Detection Agent</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />
              <span className="text-xs text-muted-foreground">Deck Organization Agent</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ============================================================
// Main Page Component
// ============================================================

export default function Page() {
  // State
  const [appState, setAppState] = useState<AppState>('input')
  const [url, setUrl] = useState('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [urlError, setUrlError] = useState('')
  const [currentStep, setCurrentStep] = useState(0)
  const [result, setResult] = useState<ExtractionResult | null>(null)
  const [artifactFiles, setArtifactFiles] = useState<ArtifactFile[]>([])
  const [errorMessage, setErrorMessage] = useState('')
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sampleData, setSampleData] = useState(false)
  const [recentExtractions, setRecentExtractions] = useState<RecentExtraction[]>([])
  const [extractionTimestamp, setExtractionTimestamp] = useState('')
  const [activeTab, setActiveTab] = useState('slides')

  const stepTimerRef = useRef<NodeJS.Timeout | null>(null)
  const abortRef = useRef(false)

  // Load recent extractions on mount
  useEffect(() => {
    setRecentExtractions(getRecentExtractions())
  }, [])

  // URL validation
  const handleUrlChange = useCallback((value: string) => {
    setUrl(value)
    setUrlError('')
    if (value.trim() && !isValidYouTubeUrl(value.trim())) {
      setUrlError('Please enter a valid YouTube URL')
    }
  }, [])

  // Paste from clipboard
  const handlePaste = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText()
      handleUrlChange(text)
    } catch {
      // clipboard access denied
    }
  }, [handleUrlChange])

  // Progress simulation
  const startProgressSimulation = useCallback(() => {
    setCurrentStep(0)
    let step = 0
    const advanceStep = () => {
      step++
      if (step < PROGRESS_STEPS.length) {
        setCurrentStep(step)
        stepTimerRef.current = setTimeout(advanceStep, STEP_TIMINGS[step] ? STEP_TIMINGS[step] - (STEP_TIMINGS[step - 1] ?? 0) : 8000)
      }
    }
    stepTimerRef.current = setTimeout(advanceStep, STEP_TIMINGS[1] ?? 8000)
  }, [])

  const stopProgressSimulation = useCallback(() => {
    if (stepTimerRef.current) {
      clearTimeout(stepTimerRef.current)
      stepTimerRef.current = null
    }
  }, [])

  // Extract slides
  const handleExtract = useCallback(async (inputUrl?: string) => {
    const targetUrl = inputUrl ?? url
    const vid = extractVideoId(targetUrl.trim())
    if (!vid) {
      setUrlError('Please enter a valid YouTube URL')
      return
    }

    setVideoId(vid)
    setAppState('processing')
    setErrorMessage('')
    setResult(null)
    setArtifactFiles([])
    abortRef.current = false
    setActiveAgentId(MANAGER_AGENT_ID)
    startProgressSimulation()

    try {
      const agentResult = await callAIAgent(
        `Extract slides from this YouTube video: ${targetUrl.trim()}`,
        MANAGER_AGENT_ID
      )

      stopProgressSimulation()

      if (abortRef.current) {
        setAppState('input')
        setActiveAgentId(null)
        return
      }

      if (agentResult?.success) {
        const data = agentResult?.response?.result
        const extractionData: ExtractionResult = {
          presentation_title: data?.presentation_title ?? '',
          video_title: data?.video_title ?? '',
          video_duration: data?.video_duration ?? '',
          total_slides: data?.total_slides ?? 0,
          sections: Array.isArray(data?.sections) ? data.sections : [],
          slides: Array.isArray(data?.slides) ? data.slides : [],
          table_of_contents: data?.table_of_contents ?? '',
          extraction_summary: data?.extraction_summary ?? '',
        }

        const files = Array.isArray(agentResult?.module_outputs?.artifact_files)
          ? agentResult.module_outputs!.artifact_files
          : []

        setResult(extractionData)
        setArtifactFiles(files as ArtifactFile[])
        setExtractionTimestamp(formatTimestamp())
        setCurrentStep(PROGRESS_STEPS.length)
        setAppState('results')

        // Save to recent
        saveRecentExtraction({
          videoId: vid,
          videoTitle: extractionData.video_title || extractionData.presentation_title || 'Untitled Video',
          slideCount: extractionData.total_slides || (Array.isArray(extractionData.slides) ? extractionData.slides.length : 0),
          timestamp: formatTimestamp(),
          url: targetUrl.trim(),
        })
        setRecentExtractions(getRecentExtractions())
      } else {
        setErrorMessage(agentResult?.error ?? agentResult?.response?.message ?? 'Extraction failed. Please try again.')
        setAppState('error')
      }
    } catch (err) {
      stopProgressSimulation()
      setErrorMessage(err instanceof Error ? err.message : 'An unexpected error occurred.')
      setAppState('error')
    } finally {
      setActiveAgentId(null)
    }
  }, [url, startProgressSimulation, stopProgressSimulation])

  // Cancel extraction
  const handleCancel = useCallback(() => {
    abortRef.current = true
    stopProgressSimulation()
    setAppState('input')
    setActiveAgentId(null)
  }, [stopProgressSimulation])

  // New extraction
  const handleNewExtraction = useCallback(() => {
    setAppState('input')
    setUrl('')
    setVideoId(null)
    setResult(null)
    setArtifactFiles([])
    setCurrentStep(0)
    setErrorMessage('')
    setLightboxIndex(null)
    setActiveTab('slides')
  }, [])

  // Download
  const handleDownload = useCallback(() => {
    if (Array.isArray(artifactFiles) && artifactFiles.length > 0) {
      const file = artifactFiles[0]
      if (file?.file_url) {
        const link = document.createElement('a')
        link.href = file.file_url
        link.download = file.name || 'slides.pptx'
        link.target = '_blank'
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
      }
    }
  }, [artifactFiles])

  // Lightbox navigation
  const openLightbox = useCallback((index: number) => setLightboxIndex(index), [])
  const closeLightbox = useCallback(() => setLightboxIndex(null), [])
  const prevSlide = useCallback(() => setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev)), [])
  const slidesLengthRef = useRef(0)

  const nextSlide = useCallback(() => {
    setLightboxIndex((prev) => {
      if (prev === null) return prev
      return prev < slidesLengthRef.current - 1 ? prev + 1 : prev
    })
  }, [])

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIndex === null) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prevSlide()
      if (e.key === 'ArrowRight') nextSlide()
      if (e.key === 'Escape') closeLightbox()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [lightboxIndex, prevSlide, nextSlide, closeLightbox])

  // Computed display data (sample or real)
  const displayResult = sampleData && appState === 'input' ? SAMPLE_RESULT : result
  const displayFiles = sampleData && appState === 'input' ? SAMPLE_ARTIFACT_FILES : artifactFiles
  const displaySlides = Array.isArray(displayResult?.slides) ? displayResult!.slides : []
  const displaySections = Array.isArray(displayResult?.sections) ? displayResult!.sections : []

  // Keep ref in sync for stable callbacks
  slidesLengthRef.current = displaySlides.length

  // Clear recent extractions
  const handleClearRecent = useCallback(() => {
    clearRecentExtractions()
    setRecentExtractions([])
  }, [])

  return (
    <ErrorBoundary>
      <div className="min-h-screen text-foreground font-sans" style={{ background: GRADIENT_BG }}>
        <Header />

        {/* Main Content */}
        <main className="pt-20 pb-32">
          {/* ===== INPUT STATE ===== */}
          {appState === 'input' && (
            <div className="max-w-3xl mx-auto px-4 sm:px-6">
              {/* Hero */}
              <div className="text-center pt-8 sm:pt-16 pb-8 sm:pb-12">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/5 border border-primary/10 mb-6">
                  <FiLayers className="w-4 h-4 text-primary" />
                  <span className="text-sm text-primary font-medium">AI-Powered Extraction</span>
                </div>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-foreground tracking-tight mb-4 font-sans">
                  Extract Slides from Any YouTube Video
                </h2>
                <p className="text-base sm:text-lg text-muted-foreground max-w-xl mx-auto">
                  Paste a YouTube link and get a beautifully organized slide deck in seconds. SlideSnap detects, de-duplicates, and structures every slide.
                </p>
              </div>

              {/* URL Input */}
              <Card className="backdrop-blur-[16px] bg-white/75 border-border/60 shadow-lg">
                <CardContent className="p-6">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1 relative">
                      <FiLink className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                      <Input
                        className="pl-12 pr-12 h-14 text-base rounded-xl border-border bg-background"
                        placeholder="Paste YouTube video link here..."
                        value={url}
                        onChange={(e) => handleUrlChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isValidYouTubeUrl(url.trim())) {
                            handleExtract()
                          }
                        }}
                      />
                      <button
                        onClick={handlePaste}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                        title="Paste from clipboard"
                      >
                        <FiClipboard className="w-5 h-5" />
                      </button>
                    </div>
                    <Button
                      size="lg"
                      className="h-14 px-8 rounded-xl text-base font-semibold"
                      disabled={!isValidYouTubeUrl(url.trim())}
                      onClick={() => handleExtract()}
                    >
                      <FiPlay className="w-5 h-5 mr-2" />
                      Extract Slides
                    </Button>
                  </div>
                  {urlError && (
                    <div className="flex items-center gap-2 mt-3 text-destructive text-sm">
                      <FiAlertCircle className="w-4 h-4" />
                      <span>{urlError}</span>
                    </div>
                  )}
                  {url.trim() && isValidYouTubeUrl(url.trim()) && (
                    <div className="flex items-center gap-2 mt-3 text-emerald-600 text-sm">
                      <FiCheck className="w-4 h-4" />
                      <span>Valid YouTube URL detected</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Sample Data Toggle */}
              <div className="flex items-center justify-center gap-3 mt-6">
                <Label htmlFor="sample-toggle" className="text-sm text-muted-foreground cursor-pointer">
                  Sample Data
                </Label>
                <Switch
                  id="sample-toggle"
                  checked={sampleData}
                  onCheckedChange={setSampleData}
                />
              </div>

              {/* Sample Data Preview */}
              {sampleData && displayResult && (
                <div className="mt-8 space-y-6">
                  <div className="text-center">
                    <Badge variant="secondary" className="text-xs">Sample Preview</Badge>
                  </div>
                  <Card className="backdrop-blur-[16px] bg-white/75 border-border/60">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg">{displayResult.presentation_title}</CardTitle>
                      <CardDescription className="flex items-center gap-4 flex-wrap">
                        <span className="flex items-center gap-1"><FiPlay className="w-3.5 h-3.5" /> {displayResult.video_title}</span>
                        <span className="flex items-center gap-1"><FiClock className="w-3.5 h-3.5" /> {displayResult.video_duration}</span>
                        <Badge variant="secondary">{displayResult.total_slides} slides</Badge>
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {displaySlides.slice(0, 4).map((slide, idx) => {
                          const style = getContentTypeStyle(slide?.content_type ?? '')
                          return (
                            <div key={idx} className={`aspect-[16/9] rounded-lg bg-gradient-to-br ${style.gradient} flex items-center justify-center p-3 relative`}>
                              <Badge className="absolute top-1.5 left-1.5 text-[10px] bg-primary text-primary-foreground">{slide?.slide_number ?? idx + 1}</Badge>
                              <p className={`text-xs font-medium text-center ${style.text} line-clamp-2`}>{slide?.title ?? ''}</p>
                            </div>
                          )
                        })}
                      </div>
                      {displayResult.extraction_summary && (
                        <div className="mt-4 p-3 rounded-lg bg-muted/50 text-sm text-muted-foreground">
                          {renderMarkdown(displayResult.extraction_summary)}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Recent Extractions */}
              {recentExtractions.length > 0 && !sampleData && (
                <div className="mt-10">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <FiClock className="w-4 h-4 text-muted-foreground" />
                      Recent Extractions
                    </h3>
                    <Button variant="ghost" size="sm" onClick={handleClearRecent} className="text-xs text-muted-foreground">
                      <FiTrash2 className="w-3.5 h-3.5 mr-1" /> Clear
                    </Button>
                  </div>
                  <div className="grid gap-3">
                    {recentExtractions.map((item, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          setUrl(item.url)
                          handleUrlChange(item.url)
                        }}
                        className="w-full text-left"
                      >
                        <Card className="backdrop-blur-[16px] bg-white/75 border-border/60 hover:shadow-md transition-all duration-200 hover:border-primary/20">
                          <CardContent className="p-4 flex items-center gap-4">
                            <div className="w-16 h-10 rounded-lg overflow-hidden bg-muted shrink-0">
                              <img
                                src={`https://img.youtube.com/vi/${item.videoId}/mqdefault.jpg`}
                                alt=""
                                className="w-full h-full object-cover"
                                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{item.videoTitle}</p>
                              <p className="text-xs text-muted-foreground">{item.slideCount} slides  {item.timestamp}</p>
                            </div>
                            <FiArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                          </CardContent>
                        </Card>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Agent Info */}
              <div className="mt-10">
                <AgentInfoSection activeAgentId={activeAgentId} />
              </div>
            </div>
          )}

          {/* ===== PROCESSING STATE ===== */}
          {appState === 'processing' && (
            <div className="max-w-3xl mx-auto px-4 sm:px-6">
              <div className="text-center pt-8 sm:pt-12 pb-8">
                <h2 className="text-2xl font-bold text-foreground mb-2">Extracting Slides...</h2>
                <p className="text-muted-foreground">This may take a moment. Our AI agents are working together.</p>
              </div>

              {/* Video Thumbnail Preview */}
              {videoId && (
                <Card className="mb-8 overflow-hidden backdrop-blur-[16px] bg-white/75 border-border/60">
                  <div className="aspect-video max-h-64 w-full overflow-hidden bg-muted relative">
                    <img
                      src={`https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`}
                      alt="Video thumbnail"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
                      }}
                    />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                      <div className="w-16 h-16 rounded-full bg-white/90 backdrop-blur flex items-center justify-center">
                        <FiFilm className="w-7 h-7 text-primary" />
                      </div>
                    </div>
                  </div>
                  <CardContent className="p-4 text-center">
                    <p className="text-sm text-muted-foreground truncate">{url}</p>
                  </CardContent>
                </Card>
              )}

              {/* Progress Stepper */}
              <Card className="backdrop-blur-[16px] bg-white/75 border-border/60 shadow-lg">
                <CardContent className="p-8">
                  <ProgressStepper currentStep={currentStep} />
                  <div className="mt-8">
                    <Progress value={Math.min(((currentStep + 1) / PROGRESS_STEPS.length) * 100, 100)} className="h-2" />
                  </div>
                </CardContent>
              </Card>

              {/* Cancel */}
              <div className="text-center mt-6">
                <Button variant="outline" onClick={handleCancel}>
                  <FiX className="w-4 h-4 mr-2" /> Cancel
                </Button>
              </div>

              {/* Agent Info */}
              <div className="mt-8">
                <AgentInfoSection activeAgentId={activeAgentId} />
              </div>
            </div>
          )}

          {/* ===== ERROR STATE ===== */}
          {appState === 'error' && (
            <div className="max-w-xl mx-auto px-4 sm:px-6 pt-16">
              <Card className="backdrop-blur-[16px] bg-white/75 border-border/60 shadow-lg">
                <CardContent className="p-8 text-center">
                  <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-destructive/10 flex items-center justify-center">
                    <FiAlertCircle className="w-8 h-8 text-destructive" />
                  </div>
                  <h3 className="text-xl font-semibold text-foreground mb-2">Extraction Failed</h3>
                  <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
                    {errorMessage || 'Something went wrong during slide extraction. Please check the URL and try again.'}
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <Button variant="outline" onClick={handleNewExtraction}>
                      <FiArrowRight className="w-4 h-4 mr-2" /> New URL
                    </Button>
                    <Button onClick={() => handleExtract()}>
                      <FiRefreshCw className="w-4 h-4 mr-2" /> Try Again
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* ===== RESULTS STATE ===== */}
          {appState === 'results' && displayResult && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6">
              {/* Summary Bar */}
              <Card className="backdrop-blur-[16px] bg-white/75 border-border/60 shadow-md mb-6">
                <CardContent className="p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h2 className="text-xl font-bold text-foreground truncate">
                        {displayResult.presentation_title || displayResult.video_title || 'Extracted Slides'}
                      </h2>
                      <div className="flex items-center gap-3 flex-wrap mt-1.5">
                        {displayResult.video_title && displayResult.presentation_title && (
                          <span className="text-sm text-muted-foreground flex items-center gap-1 truncate max-w-xs">
                            <FiPlay className="w-3.5 h-3.5 shrink-0" /> {displayResult.video_title}
                          </span>
                        )}
                        {displayResult.video_duration && (
                          <span className="text-sm text-muted-foreground flex items-center gap-1">
                            <FiClock className="w-3.5 h-3.5" /> {displayResult.video_duration}
                          </span>
                        )}
                        {extractionTimestamp && (
                          <span className="text-xs text-muted-foreground">{extractionTimestamp}</span>
                        )}
                      </div>
                    </div>
                    <Badge className="text-base px-4 py-1.5 bg-primary text-primary-foreground shrink-0">
                      {displayResult.total_slides || displaySlides.length} Slides
                    </Badge>
                  </div>
                </CardContent>
              </Card>

              {/* Tabs: Slides / Table of Contents / Summary */}
              <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-6">
                <TabsList className="mb-4">
                  <TabsTrigger value="slides" className="gap-1.5">
                    <FiGrid className="w-4 h-4" /> Slides
                  </TabsTrigger>
                  {displayResult.table_of_contents && (
                    <TabsTrigger value="toc" className="gap-1.5">
                      <FiLayers className="w-4 h-4" /> Contents
                    </TabsTrigger>
                  )}
                  {displayResult.extraction_summary && (
                    <TabsTrigger value="summary" className="gap-1.5">
                      <FiInfo className="w-4 h-4" /> Summary
                    </TabsTrigger>
                  )}
                </TabsList>

                {/* Slides Grid Tab */}
                <TabsContent value="slides">
                  {displaySlides.length > 0 ? (
                    <>
                      {/* Section filters */}
                      {displaySections.length > 1 && (
                        <div className="flex flex-wrap gap-2 mb-6">
                          <Badge variant="outline" className="cursor-default">All Sections</Badge>
                          {displaySections.map((sec, idx) => (
                            <Badge key={idx} variant="secondary" className="cursor-default">
                              {sec?.section_name ?? `Section ${sec?.section_number ?? idx + 1}`}
                            </Badge>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {displaySlides.map((slide, idx) => (
                          <SlideCard
                            key={slide?.slide_number ?? idx}
                            slide={slide}
                            onClick={() => openLightbox(idx)}
                          />
                        ))}
                      </div>
                    </>
                  ) : (
                    <Card className="backdrop-blur-[16px] bg-white/75 border-border/60">
                      <CardContent className="p-12 text-center">
                        <FiSearch className="w-12 h-12 mx-auto text-muted-foreground/40 mb-4" />
                        <h3 className="text-lg font-semibold text-foreground mb-2">No Slides Detected</h3>
                        <p className="text-sm text-muted-foreground max-w-md mx-auto mb-6">
                          The video might not contain presentation slides, or the slides were too similar to differentiate. Try a different video with clearer slide transitions.
                        </p>
                        <Button onClick={handleNewExtraction}>
                          <FiRefreshCw className="w-4 h-4 mr-2" /> Try Another Video
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>

                {/* Table of Contents Tab */}
                {displayResult.table_of_contents && (
                  <TabsContent value="toc">
                    <Card className="backdrop-blur-[16px] bg-white/75 border-border/60">
                      <CardContent className="p-6">
                        <h3 className="text-lg font-semibold mb-4">Table of Contents</h3>
                        <div className="prose prose-sm max-w-none">
                          {renderMarkdown(displayResult.table_of_contents)}
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>
                )}

                {/* Summary Tab */}
                {displayResult.extraction_summary && (
                  <TabsContent value="summary">
                    <Card className="backdrop-blur-[16px] bg-white/75 border-border/60">
                      <CardContent className="p-6">
                        <h3 className="text-lg font-semibold mb-4">Extraction Summary</h3>
                        <div className="prose prose-sm max-w-none">
                          {renderMarkdown(displayResult.extraction_summary)}
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>
                )}
              </Tabs>

              {/* Agent Info at bottom */}
              <div className="mt-6">
                <AgentInfoSection activeAgentId={activeAgentId} />
              </div>
            </div>
          )}
        </main>

        {/* ===== STICKY BOTTOM ACTION BAR (Results) ===== */}
        {appState === 'results' && (
          <div className="fixed bottom-0 left-0 right-0 z-30 backdrop-blur-[16px] bg-white/80 border-t border-border shadow-lg">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <FiFilm className="w-5 h-5 text-primary shrink-0" />
                <span className="text-sm font-medium text-foreground truncate hidden sm:inline">
                  {displayResult?.presentation_title || displayResult?.video_title || 'Slides'}
                </span>
                <Badge variant="secondary" className="shrink-0">{displaySlides.length} slides</Badge>
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" onClick={handleNewExtraction}>
                  <FiRefreshCw className="w-4 h-4 mr-2" /> New Extraction
                </Button>
                {Array.isArray(displayFiles) && displayFiles.length > 0 && (
                  <Button onClick={handleDownload}>
                    <FiDownload className="w-4 h-4 mr-2" /> Download PPT
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ===== LIGHTBOX ===== */}
        {lightboxIndex !== null && (
          <SlideLightbox
            slides={displaySlides}
            currentIndex={lightboxIndex}
            onClose={closeLightbox}
            onPrev={prevSlide}
            onNext={nextSlide}
          />
        )}
      </div>
    </ErrorBoundary>
  )
}
