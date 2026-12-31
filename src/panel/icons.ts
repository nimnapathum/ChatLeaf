const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  /** The ChatLeaf mark: a sheet between two crop marks. */
  leaf: icon('<path d="M2 7V2h5M22 17v5h-5"/><path d="M7 5h7l4 4v10H7z"/><path d="M14 5v4h4"/>'),
  copy: icon('<path d="M9 9h11v11H9z"/><path d="M15 9V4H4v11h5"/>'),
  more: icon('<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="3.4"/>'),
  ticks: icon('<path d="m3.5 7 2 2L9 5M3.5 16l2 2L9 14M12.5 7.5h8M12.5 16.5h8"/>'),
  /** Sheets held by two rings. */
  binder: icon('<path d="M7 3.5h12v17H7z"/><path d="M4 8h5M4 16h5"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  minus: icon('<path d="M5 12h14"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
  done: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  alert: icon('<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/>'),
};
