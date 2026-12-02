"use client";

import { useEffect, useMemo, useState } from "react";

type Approval = {
  id: string;
  revision: number;
  status: string;
  updatedAt: string;
  invoice: { invoiceNumber?: string; location?: string; address?: string; tracking?: string; completed?: string; technicians?: string; category?: string; summary?: string; totals?: { grand?: string }; estimatedGrossProfit?: { amount: number; margin: number | null } };
  costingTotals?: { wages: number; taxes: number; parts: number };
  reviewers?: { name?: string; decision?: string; reason?: string }[];
};
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
const invoiceAmount = (record: Approval) => {
  const value = (record.invoice.totals?.grand || "").replace(/[$,\s]/g, "");
  return value && Number.isFinite(Number(value)) ? Number(value) : null;
};

export default function ApprovedInvoicesPage() {
  const [records, setRecords] = useState<Approval[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("Loading approved invoices…");
  const [sendingId, setSendingId] = useState("");

  useEffect(() => {
    fetch("/api/invoice-approvals?archive=1", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json();
      })
      .then((items: Approval[]) => {
        setRecords(items.filter((item) => item.status === "approved"));
        setMessage("");
      })
      .catch(() => setMessage("Approved invoices could not be loaded."));
  }, []);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return records;
    return records.filter((record) => [record.invoice.invoiceNumber, record.invoice.location, record.invoice.address, record.invoice.tracking, record.invoice.technicians, record.invoice.category, record.invoice.summary]
      .some((value) => String(value || "").toLowerCase().includes(term)));
  }, [records, query]);
  const totals = useMemo(() => filtered.reduce((sum, record) => {
    const revenue = invoiceAmount(record);
    if (revenue == null) sum.missingIncome++;
    else sum.income += revenue;
    const costs = record.costingTotals;
    const profit = record.invoice.estimatedGrossProfit?.amount;
    if (typeof profit === "number" && Number.isFinite(profit)) {
      sum.knownProfit += profit;
      sum.withProfit++;
    }
    if (revenue != null && costs && typeof profit === "number" && Number.isFinite(profit)) {
      sum.complete++;
      sum.costedIncome += revenue;
      sum.wages += costs.wages;
      sum.taxes += costs.taxes;
      sum.parts += costs.parts;
      sum.profit += profit;
    }
    return sum;
  }, {income:0,missingIncome:0,costedIncome:0,wages:0,taxes:0,parts:0,profit:0,complete:0,knownProfit:0,withProfit:0}), [filtered]);

  async function emailCopy(record: Approval) {
    setSendingId(record.id);
    setMessage("");
    try {
      const response = await fetch("/api/invoice-approvals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ copyId: record.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Copy could not be sent.");
      setMessage("Invoice copy emailed to gary@frontlineworldwide.com.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSendingId("");
    }
  }

  return <main className="archivePage">
    <header><div><p>Frontline Pro Services</p><h1>Approved Invoices</h1></div><nav><a href="/invoice-creator">New Invoice</a><a href="/fedex-tracker">Back to Tracker</a></nav></header>
    <section className="archiveWrap">
      <div className="archiveTools"><div><strong>{filtered.length}</strong><span> approved invoices</span></div><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoice, location, or tracking number" /></div>
      {message && <p className="message">{message}</p>}
      {filtered.length > 0 && <section className="runningTotals" aria-label="Approved invoice running totals">
        <h2>Running totals {query.trim() ? "for search results" : "for all approved invoices"}</h2>
        <p><strong>Approved invoice income: {money(totals.income)}</strong> · Invoiced, not necessarily collected.{totals.missingIncome > 0 && ` ${totals.missingIncome} missing invoice totals.`}</p>
        <p>Estimated profit saved: <strong>{totals.withProfit ? money(totals.knownProfit) : "Not recorded"}</strong> across {totals.withProfit} of {filtered.length} invoices.</p>
        <p>Full costing available for {totals.complete} of {filtered.length} invoices. Invoices without a saved breakdown are excluded from the figures below.</p>
        {totals.complete > 0 && <dl>
          <div><dt>Income with full costing</dt><dd>{money(totals.costedIncome)}</dd></div>
          <div><dt>Wages</dt><dd>{money(totals.wages)}</dd></div>
          <div><dt>Employer taxes</dt><dd>{money(totals.taxes)}</dd></div>
          <div><dt>Parts at cost</dt><dd>{money(totals.parts)}</dd></div>
          <div><dt>Estimated gross profit</dt><dd>{money(totals.profit)}{totals.costedIncome > 0 ? ` (${(100 * totals.profit / totals.costedIncome).toFixed(1)}%)` : ""}</dd></div>
        </dl>}
      </section>}
      <div className="invoiceList">
        {filtered.map((record) => {
          const approval = record.reviewers?.find((reviewer) => reviewer.decision === "approved");
          return <article key={record.id}>
            <div><h2>{record.invoice.location || "No location"} · {record.invoice.tracking || "No tracking number"}</h2><p>Invoice {record.invoice.invoiceNumber || "not entered"} · Revision {record.revision} · {record.invoice.totals?.grand || "$0.00"}</p><p>{record.invoice.completed || new Date(record.updatedAt).toLocaleDateString()} · {record.invoice.category || "Job type not entered"}</p><p>Technicians: {record.invoice.technicians || "Not entered"}</p>{record.invoice.estimatedGrossProfit && <p>Estimated gross profit: <strong>{money(record.invoice.estimatedGrossProfit.amount)}</strong>{record.invoice.estimatedGrossProfit.margin != null ? ` (${record.invoice.estimatedGrossProfit.margin}%)` : ""}</p>}{approval && <small>{approval.name || "Reviewer"}: approved</small>}</div>
            <div className="rowActions"><a href={`/invoice-creator?invoice=${encodeURIComponent(record.id)}`}>View Invoice</a><button disabled={sendingId === record.id} onClick={() => void emailCopy(record)}>{sendingId === record.id ? "Sending…" : "Email Me Copy"}</button></div>
          </article>;
        })}
        {!message && !filtered.length && <p className="empty">No approved invoices match your search.</p>}
      </div>
    </section>
    <style jsx>{`
      .runningTotals{padding:16px 18px;margin-bottom:18px;background:white;border:1px solid #cbd8e4;border-radius:14px}.runningTotals h2{font-size:19px;margin:0 0 8px;color:#143f68}.runningTotals dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}.runningTotals dd{margin:4px 0 0;font-weight:800}
      .archivePage{min-height:100vh;background:#edf3f7;color:#172b3d;font:15px Arial,sans-serif}header{background:linear-gradient(110deg,#32105f,#4a148c);color:white;padding:20px max(18px,calc((100% - 1100px)/2));display:flex;justify-content:space-between;align-items:center;gap:16px}header p{margin:0 0 4px;text-transform:uppercase;letter-spacing:2px;font-size:11px;font-weight:800}h1{margin:0}nav{display:flex;gap:10px}nav a,.rowActions a,.rowActions button{border:0;border-radius:9px;padding:11px 15px;font-weight:800;text-decoration:none;cursor:pointer}nav a{background:white;color:#4a148c}.archiveWrap{max-width:1100px;margin:auto;padding:28px 16px 70px}.archiveTools{display:flex;justify-content:space-between;align-items:center;gap:18px;margin-bottom:18px}.archiveTools strong{font-size:30px;color:#143f68}.archiveTools input{width:min(480px,100%);padding:13px;border:1px solid #b9c9d8;border-radius:10px;font:inherit}.message,.empty{padding:16px;border-radius:10px;background:white;color:#60758a}.invoiceList{display:grid;gap:12px}.invoiceList article{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:18px;background:white;border:1px solid #cbd8e4;border-radius:14px;box-shadow:0 4px 15px #1734530c}.invoiceList h2{margin:0 0 7px;color:#143f68;font-size:19px}.invoiceList p{margin:4px 0;color:#60758a}.invoiceList small{display:block;margin-top:7px;color:#08785c;font-weight:800}.rowActions{display:flex;gap:8px}.rowActions a{background:#1670ad;color:white}.rowActions button{background:#e7f1fa;color:#143f68}.rowActions button:disabled{opacity:.6;cursor:wait}@media(max-width:700px){header,.archiveTools,.invoiceList article{align-items:stretch;flex-direction:column}.archiveTools input{width:100%}.rowActions{flex-direction:column}.rowActions a,.rowActions button{text-align:center}}
    `}</style>
  </main>;
}
