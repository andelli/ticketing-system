import { useState } from 'react';
import { Download, FileText, Image as ImageIcon, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { assetUrl } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { Attachment } from '@/lib/types';

function isImage(a: Attachment) {
  return a.mimeType?.startsWith('image/') || a.isImage;
}

export function AttachmentPill({ attachment, onRemove }: { attachment: Attachment; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  const image = isImage(attachment);

  return (
    <>
      {image ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group relative h-16 w-16 overflow-hidden rounded border border-border bg-muted"
        >
          <img src={assetUrl(attachment.url)} alt={attachment.filename} className="h-full w-full object-cover" />
          {onRemove && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="absolute right-0.5 top-0.5 rounded bg-black/70 p-0.5 opacity-0 transition group-hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </span>
          )}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2 py-1 text-xs">
          <FileText className="h-3.5 w-3.5 text-muted-foreground" />
          <a href={assetUrl(attachment.url)} target="_blank" rel="noreferrer" className="max-w-[140px] truncate hover:underline">
            {attachment.filename}
          </a>
          <a href={assetUrl(attachment.url)} download={attachment.filename} className="text-muted-foreground hover:text-foreground">
            <Download className="h-3 w-3" />
          </a>
          {onRemove && (
            <button type="button" onClick={onRemove} className="text-muted-foreground hover:text-red-600 dark:hover:text-red-400">
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      )}

      {image && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-3xl p-2" hideClose>
            <DialogTitle className="sr-only">{attachment.filename}</DialogTitle>
            <div className="relative">
              <button
                onClick={() => setOpen(false)}
                className="absolute right-2 top-2 z-10 rounded bg-black/70 p-1 text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <img src={assetUrl(attachment.url)} alt={attachment.filename} className="max-h-[80vh] w-full rounded object-contain" />
              <div className="flex items-center justify-between px-2 py-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="h-3 w-3" /> {attachment.filename}
                </span>
                <a href={assetUrl(attachment.url)} download={attachment.filename} className="hover:text-foreground">
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function AttachmentGrid({ attachments, className }: { attachments: Attachment[]; className?: string }) {
  if (!attachments?.length) return null;
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {attachments.map((a) => (
        <AttachmentPill key={a.id} attachment={a} />
      ))}
    </div>
  );
}
