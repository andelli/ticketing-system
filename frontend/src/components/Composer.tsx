import { useRef, useState } from 'react';
import { Paperclip, Send, Globe, Lock, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { AttachmentPill } from '@/components/AttachmentViewer';
import { uploadFiles } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Attachment } from '@/lib/types';

const ACCEPT = '.png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.pcap,.cfg,.csv';
const MAX_SIZE = 25 * 1024 * 1024;

export interface ComposerSubmit {
  body: string;
  isPublicUpdate: boolean;
  attachmentIds: string[];
}

interface ComposerProps {
  onSubmit: (payload: ComposerSubmit) => Promise<void>;
  placeholder?: string;
  allowPublicToggle?: boolean;
  publicDefault?: boolean;
  className?: string;
  submitLabel?: string;
}

export function Composer({
  onSubmit,
  placeholder = 'Write a technical update, finding, or remediation step… (paste a screenshot with Ctrl+V)',
  allowPublicToggle = true,
  publicDefault = false,
  className,
  submitLabel = 'Send Update',
}: ComposerProps) {
  const [body, setBody] = useState('');
  const [isPublic, setIsPublic] = useState(publicDefault);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const oversized = list.find((f) => f.size > MAX_SIZE);
    if (oversized) {
      toast.error(`File ${oversized.name} exceeds 25MB`);
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadFiles(list);
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload file');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  const submit = async () => {
    if (!body.trim() && attachments.length === 0) {
      toast.error('Write a message or attach a file');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({ body: body.trim(), isPublicUpdate: isPublic, attachmentIds: attachments.map((a) => a.id) });
      setBody('');
      setAttachments([]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send update');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={cn(
        'rounded-md border bg-background transition-colors',
        dragOver ? 'border-primary/70 bg-primary/5' : 'border-border',
        className,
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
      }}
    >
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onPaste={handlePaste}
        placeholder={placeholder}
        className="min-h-[90px] resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit();
        }}
      />

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
          {attachments.map((a) => (
            <AttachmentPill
              key={a.id}
              attachment={a}
              onRemove={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-border px-2 py-1.5">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <Button type="button" variant="ghost" size="iconSm" onClick={() => inputRef.current?.click()} title="Attach file">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        </Button>

        {allowPublicToggle && (
          <button
            type="button"
            onClick={() => setIsPublic((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors',
              isPublic
                ? 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300'
                : 'border-border bg-background text-muted-foreground hover:text-foreground',
            )}
            title="Public updates are visible on the external tracking portal"
          >
            {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {isPublic ? 'Public Update' : 'Internal'}
          </button>
        )}

        <span className="ml-auto hidden text-[10px] text-muted-foreground sm:inline">
          Ctrl+V screenshot · Ctrl+Enter send
        </span>
        <Button type="button" size="sm" onClick={() => void submit()} disabled={submitting || uploading}>
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
