"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

interface QrCodeBoxProps {
  value: string;
}

export function QrCodeBox({ value }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: 192,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0B0F17",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setErrorMsg("");
        }
      })
      .catch(() => {
        if (active) {
          setErrorMsg("Unable to generate QR code.");
        }
      });
    return () => {
      active = false;
    };
  }, [value]);

  if (errorMsg) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-3 text-xs text-rose-300">
        {errorMsg}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div className="flex h-36 w-36 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-xs text-slate-400 sm:h-40 sm:w-40">
        Generating QR...
      </div>
    );
  }

  return (
    <div className="inline-block overflow-hidden rounded-xl border border-white/20 bg-white p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={dataUrl}
        alt={`QR code to join room ${value}`}
        width={160}
        height={160}
        className="block h-36 w-36 sm:h-40 sm:w-40"
      />
    </div>
  );
}
