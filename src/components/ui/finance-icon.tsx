type IconName = "wallet" | "in" | "out" | "plus" | "history" | "chart" | "report";

export function FinanceIcon({ name }: { name: IconName }) {
  const paths = {
    wallet: <><rect x="3" y="5" width="18" height="15" rx="3" /><path d="M3 9h18M16 14h2" /></>,
    in: <><path d="M17 5 5 17M5 7v10h10" /></>,
    out: <><path d="M5 17 17 5M7 5h10v10" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    history: <><path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2" /></>,
    chart: <><path d="M4 4v16h16M7 14l4-4 4 2 5-6" /></>,
    report: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5" /></>,
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">{paths[name]}</svg>;
}
