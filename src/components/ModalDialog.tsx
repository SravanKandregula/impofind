"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  dialogClassName?: string;
  headerClassName?: string;
  children: ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  dialogClassName = "",
  headerClassName = "",
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [open]);

  // Safari fallback for light-dismiss when HTMLDialogElement.prototype.closedBy is absent.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleNativeClose);

    if ("closedBy" in HTMLDialogElement.prototype) {
      return () => {
        dialog.removeEventListener("close", handleNativeClose);
      };
    }

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);

    return () => {
      dialog.removeEventListener("close", handleNativeClose);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className={`impofind-dialog ${dialogClassName}`.trim()}
    >
      <div
        className={`relative z-10 flex items-center justify-between border-b border-white/15 px-5 py-4 ${headerClassName}`.trim()}
      >
        <h1 id={titleId} className="text-base font-bold tracking-tight text-white">
          {title}
        </h1>
        <form method="dialog">
          <button
            type="submit"
            aria-label={`Close ${title}`}
            className="dialog-close-compact inline-flex items-center justify-center rounded-md border border-white/25 bg-white/5 text-base leading-none text-slate-300 hover:bg-white/15 hover:text-white"
          >
            ×
          </button>
        </form>
      </div>
      <div className="relative z-10 overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}
