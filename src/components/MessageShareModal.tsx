import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { Modal } from './Modal';
import { buildWhatsAppUrl, normalizePkPhone } from '../lib/messaging';

interface MessageShareModalProps {
  title: string;
  initialPhone?: string;
  initialMessage: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export function MessageShareModal({
  title,
  initialPhone = '',
  initialMessage,
  onClose,
  onToast,
}: MessageShareModalProps) {
  const [phone, setPhone] = useState(initialPhone);
  const [message, setMessage] = useState(initialMessage);
  const [copied, setCopied] = useState(false);

  const normalizedPhone = normalizePkPhone(phone);
  const waUrl = buildWhatsAppUrl(phone, message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onToast?.('Message copied to clipboard');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = message;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        onToast?.('Message copied');
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <Modal open={true} title={title} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-extrabold text-muted">
            WhatsApp Phone Number
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0300-1234567 or +923001234567"
            className="w-full rounded-[11px] border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-teal"
          />
          {phone && !normalizedPhone && (
            <p className="mt-1 text-[11px] font-semibold text-red">
              Number looks too short — WhatsApp will open contact picker instead.
            </p>
          )}
          {!phone && (
            <p className="mt-1 text-[11px] text-muted">
              Leave blank to pick the recipient inside WhatsApp.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-extrabold text-muted">Message Preview</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={9}
            className="w-full rounded-[11px] border border-line bg-[#f9fbfd] px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-teal"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-xs font-extrabold text-ink transition hover:bg-bg"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-green" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy text'}
          </button>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onToast?.('Opening WhatsApp...')}
            className="btn-shadow inline-flex items-center gap-1.5 rounded-[10px] bg-[#1f8a4c] px-4 py-2.5 text-xs font-extrabold text-white transition hover:brightness-95"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Open in WhatsApp
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
        </div>
      </div>
    </Modal>
  );
}
