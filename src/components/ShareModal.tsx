import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, QrCode, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareModal({ open, onClose }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

  useEffect(() => {
    if (!open || !shareUrl) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#818cf8', light: '#0c0c0e' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/85 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#0c0c0e]/95 p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="share-dialog-title"
                  className="flex items-center gap-2 text-sm font-semibold text-teal-400"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share Portfolio Link</span>
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Send this link to recruiters, colleagues, or embed it in your social profiles.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close share dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label htmlFor="share-url-input" className="block text-xs font-mono text-slate-400">
                Shareable URL
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
                <input
                  id="share-url-input"
                  type="text"
                  readOnly
                  value={shareUrl}
                  onClick={(e) => e.currentTarget.select()}
                  className="w-full bg-transparent text-xs font-mono text-slate-300 focus:outline-none select-all"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2500);
                    } catch {
                      // ignore
                    }
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-teal-400 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-center space-y-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-indigo-400">
                <QrCode className="h-3.5 w-3.5" />
                <span>Mobile &amp; Web QR Code</span>
              </span>
              <div className="rounded-xl border border-white/10 bg-[#0c0c0e] p-3">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Portfolio live URL QR code"
                    className="h-28 w-28"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-28 w-28 items-center justify-center text-xs text-slate-500 font-mono">
                    Generating...
                  </div>
                )}
              </div>
              <p className="max-w-[280px] text-xs text-slate-400 leading-relaxed">
                Recruiters can scan this QR code with a smartphone camera to open the portfolio instantly.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs text-slate-400 space-y-1 leading-relaxed">
              <p className="font-mono text-teal-400 font-semibold">Public Sharing Mode</p>
              <p>
                Visitors can browse your CV, projects, album gallery, and download your active PDF resume.
              </p>
              <p>Admin controls remain locked behind your private passcode.</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              Close Dialog
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
