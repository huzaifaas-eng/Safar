import React, { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';
import { btnPrimary } from './ui';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          title="Install mobile app"
          aria-label="Install mobile app"
          className="grid h-[38px] w-[38px] place-items-center rounded-[12px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          <Smartphone className="h-4 w-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[13px] border border-teal/35 bg-teal-soft px-4 py-2.5 text-[12px] font-extrabold text-teal transition hover:brightness-97"
        >
          <Smartphone className="h-4 w-4" />
          Install on Phone (Android / iPhone)
        </button>
      )}

      <Modal
        open={showGuide}
        title="Install on your phone"
        onClose={() => setShowGuide(false)}
        maxWidthClass="max-w-[440px]"
      >
        {isIOS ? (
          <div className="space-y-2.5 text-[12px] leading-relaxed text-ink">
            <p className="m-0">
              Install <strong>Fleet &amp; School Manager</strong> on your iPhone or iPad home screen:
            </p>
            <ol className="m-0 list-decimal space-y-1.5 pl-5">
              <li>Open this app link in <strong>Safari</strong>.</li>
              <li>Tap the <strong>Share</strong> button at the bottom toolbar.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> — it launches full screen like a native app.</li>
            </ol>
          </div>
        ) : (
          <div className="space-y-3 text-[12px] leading-relaxed text-ink">
            <p className="m-0">
              Install <strong>Fleet &amp; School Manager</strong> directly on Android — no Play
              Store wait needed:
            </p>
            <ol className="m-0 list-decimal space-y-1.5 pl-5">
              <li>Open your published app link in <strong>Chrome</strong> on Android.</li>
              <li>Tap the <strong>⋮ menu</strong> in the top-right corner.</li>
              <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</li>
            </ol>
            <div className="rounded-[12px] border border-line bg-[#f4f7fa] p-3 text-[11px] text-muted">
              <b className="block font-extrabold text-navy">Need a standalone .apk file?</b>
              Publish this app first so it has a live HTTPS link, then paste that link into{' '}
              <strong>PWABuilder.com</strong> to generate a downloadable Android <strong>.apk</strong>{' '}
              package automatically from this app&apos;s manifest and icons.
            </div>
          </div>
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={() => setShowGuide(false)} className={btnPrimary}>
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
}
