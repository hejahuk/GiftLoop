import { Crop } from './Crop'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Camera,
  Check,
  ChevronDown,
  ImagePlus,
  ImageOff,
  LoaderCircle,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Profile } from '../data/types'
import { readableError, useApp } from '../state'

export function Picture({
  src,
  alt,
  className = '',
}: {
  src: string
  alt: string
  className?: string
}) {
  const [failed, setFailed] = useState('')
  return !src || failed === src ? (
    <span role="img" aria-label={alt} className={'fallback ' + className}>
      <ImageOff />
    </span>
  ) : (
    <img decoding="async" className={className} src={src} alt={alt} onError={() => setFailed(src)} />
  )
}

export function Avatar({ person, size = 40 }: { person: Profile; size?: number }) {
  const [failed, setFailed] = useState('')
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {person.photo && person.photo !== failed ? (
        <img
          alt=""
          referrerPolicy="no-referrer"
          src={person.photo}
          onError={() => setFailed(person.photo)}
        />
      ) : (
        person.name.charAt(0).toUpperCase()
      )}
    </span>
  )
}

export function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="empty">
      <span className="emblem">
        <Icon size={32} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </section>
  )
}

export function Modal({
  title,
  wide,
  children,
  busy,
  onClose,
}: {
  title: string
  onClose?: () => void
  wide?: boolean
  children: ReactNode
  busy?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { open } = useApp()
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={dialog}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        // A photo preview can sit above an open offer. Dismiss only the top dialog.
        e.stopPropagation()
        e.preventDefault()
        if (!busy) onClose ? onClose() : open(null)
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) onClose ? onClose() : open(null)
      }}
    >
      <div className="modal-content">
        <header className="modal-header">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            aria-label="Close"
            type="button"
            onClick={() => (onClose ? onClose() : open(null))}
            disabled={busy}
          >
            <X size={22} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function run(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(readableError(e))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { run, busy, error, setError }
}

export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="error-note">
      {error}
    </div>
  ) : null
}
export function Spinner() {
  return <LoaderCircle className="animate-spin" aria-label="Loading" size={20} />
}

export function Choice<T extends string>({
  choices,
  active,
  onChange,
}: {
  choices: [T, string, number][]
  active: T
  onChange: (value: T) => void
}) {
  return (
    <div className="filters">
      {choices.map(([id, label, count]) => (
        <button key={id} onClick={() => onChange(id)} aria-pressed={id === active}>
          {label}
          <span>{count}</span>
        </button>
      ))}
    </div>
  )
}

export function Select({ children, ...props }: React.ComponentProps<'select'>) {
  return (
    <div className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={17} />
    </div>
  )
}

export function PhotoPicker({
  original = '',
  photo,
  setPhoto,
  round = false,
}: {
  original?: string
  photo: Blob | null
  setPhoto: (v: Blob | null) => void
  round?: boolean
}) {
  const upload = useRef<HTMLInputElement>(null)
  const [front, setFront] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const { busy, error, run } = useAction()
  const preview = usePreview(photo)
  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void run(async () => setPhoto(await compressPhoto(file)))
  }
  return (
    <div>
      <div className="photo-picker">
        <span className={'photo-preview ' + (round ? 'rounded-full' : 'rounded-xl')}>
          {busy ? (
            <Spinner />
          ) : preview || original ? (
            <Picture src={preview || original} alt="Photo preview" />
          ) : (
            <ImagePlus size={32} />
          )}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn small outline"
            type="button"
            disabled={busy}
            onClick={() => upload.current?.click()}
          >
            <ImagePlus size={16} /> {preview || original ? 'Change photo' : 'Upload photo'}
          </button>
          <button
            className="btn small outline"
            type="button"
            disabled={busy}
            onClick={() => camera.current?.click()}
          >
            <Camera size={17} /> Take photo
          </button>
          <button
            type="button"
            className="text-sm underline"
            aria-pressed={front}
            onClick={() => setFront(!front)}
          >
            {front ? 'Front camera' : 'Rear camera'}
          </button>
        </div>
        <input
          hidden
          type="file"
          accept="image/*"
          aria-label="Choose photo from gallery"
          onChange={choose}
          ref={upload}
        />
        <input
          hidden
          type="file"
          accept="image/*"
          aria-label="Use camera"
          capture={front ? 'user' : 'environment'}
          onChange={choose}
          ref={camera}
        />
      </div>
      {preview && <Crop src={preview} key={preview} apply={setPhoto} />}
      <ErrorNotice error={error} />
    </div>
  )
}

export function usePreview(blob: Blob | null) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!blob) {
      setSrc('')
      return
    }
    const url = URL.createObjectURL(blob)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return src
}

// Re-encode to strip GPS metadata and keep both chat and listing uploads small.
export async function compressPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size > 32 * 1024 * 1024)
    throw new Error('Choose an image under 32 MB.')
  const image = new Image()
  const src = URL.createObjectURL(file)
  try {
    image.src = src
    await image.decode()
    const ratio = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), 'image/jpeg', 0.86),
    )
  } catch {
    throw new Error('That photo couldn’t be read. Try a JPEG or PNG.')
  } finally {
    URL.revokeObjectURL(src)
  }
}

export function Confirm({
  title,
  children,
  label,
  onConfirm,
  danger = false,
}: {
  title: string
  children: ReactNode
  label: string
  onConfirm: () => Promise<void>
  danger?: boolean
}) {
  const { open } = useApp()
  const { busy, error, run } = useAction()
  return (
    <Modal title={title} busy={busy}>
      <div className="modal-body">
        <div className="muted break-words">{children}</div>
        <ErrorNotice error={error} />
        <div className="actions">
          <button className="btn outline" disabled={busy} onClick={() => open(null)}>
            Cancel
          </button>
          <button
            className={'btn ' + (danger ? 'danger' : '')}
            disabled={busy}
            onClick={() => run(onConfirm)}
          >
            {busy ? <Spinner /> : !danger && <Check size={17} />}
            {label}
          </button>
        </div>
      </div>
    </Modal>
  )
}
