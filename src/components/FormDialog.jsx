import { useEffect, useRef } from "react";

const DISCARD_MESSAGE = "Há dados que ainda não foram salvos. Fechar e perder o que foi digitado?";

/**
 * Janela dos formulários. Clicar fora ou apertar Esc com algo digitado pede confirmação.
 * `resetKey` muda quando o formulário é salvo e continua aberto: o que veio antes já não se perde.
 */
export default function FormDialog({
  children,
  onClose,
  label = "Formulário de cadastro",
  resetKey,
}) {
  const changed = useRef(false);
  useEffect(() => { changed.current = false; }, [resetKey]);
  const requestClose = () => {
    if (!changed.current || window.confirm(DISCARD_MESSAGE)) onClose();
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") requestClose();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="form-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        className="form-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onChange={() => { changed.current = true; }}
      >
        {children}
      </section>
    </div>
  );
}
