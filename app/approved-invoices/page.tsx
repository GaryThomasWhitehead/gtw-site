"use client";

import { useEffect, useMemo, useState } from "react";

type Approval = {
  id: string;
  revision: number;
  status: string;
  updatedAt: string;
  invoice: { invoiceNumber?: string; location?: string; address?: string; tracking?: string; completed?: string; technicians?: string; category?: string; summary?: string; totals?: { grand?: string }; estimatedGrossProfit?: { amount: number; margin: number | null } };
  costingTotals?: { wages: number; taxes: number; parts: number; hours?: number };
  reviewers?: { name?: string; decision?: string; reason?: string; decidedAt?: string }[];
};
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
const pacificDate = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Los_Angeles", year:"numeric", month:"2-digit", day:"2-digit" });
function approvalDate(record: Approval) {
  const value = record.reviewers?.find(reviewer => reviewer.decision === "approved")?.decidedAt;
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf()) ? pacificDate.format(date) : "";
}
const invoiceAmount = (record: Approval) => {
  const value = (record.invoice.totals?.grand || "").replace(/[$,\s]/g, "");
  return value && Number.isFinite(Number(value)) ? Number(value) : null;
};

export default function ApprovedInvoicesPage() {
  const [records, setRecords] = useState<Approval[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("Loading approved invoices…");
  const [sendingId, setSendingId] = useState("");
  const [profitView, setProfitView] = useState(false);
  const [tracking, setTracking] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [period, setPeriod] = useState("all");
  const [overheadRate, setOverheadRate] = useState("43.00");

  useEffect(() => {
    setProfitView(new URLSearchParams(window.location.search).get("view") === "profit");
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
    return records.filter((record) => {
      if (profitView) {
        const day = approvalDate(record);
        const number = tracking.trim().toLowerCase();
        return (!number || String(record.invoice.tracking || "").trim().toLowerCase() === number)
          && (!(from || to) || (day && (!from || day >= from) && (!to || day <= to)));
      }
      return !term || [record.invoice.invoiceNumber, record.invoice.location, record.invoice.address, record.invoice.tracking, record.invoice.technicians, record.invoice.category, record.invoice.summary]
        .some((value) => String(value || "").toLowerCase().includes(term));
    });
  }, [records, query, profitView, tracking, from, to]);
  function selectPeriod(value: string) {
    setPeriod(value);
    const today = pacificDate.format(new Date());
    if (value === "month") { setFrom(today.slice(0,7) + "-01"); setTo(today); }
    if (value === "year") { setFrom(today.slice(0,4) + "-01-01"); setTo(today); }
    if (value === "all") { setFrom(""); setTo(""); }
  }
  const overallIncome = useMemo(() => records.reduce((sum, record) => sum + (invoiceAmount(record) ?? 0), 0), [records]);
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
      if (typeof costs.hours === "number" && Number.isFinite(costs.hours)) {
        sum.hours += costs.hours;
        sum.withHours++;
        sum.hoursIncome += revenue;
        sum.hoursProfit += profit;
      }
    }
    return sum;
  }, {income:0,missingIncome:0,costedIncome:0,wages:0,taxes:0,parts:0,profit:0,complete:0,knownProfit:0,withProfit:0,hours:0,withHours:0,hoursIncome:0,hoursProfit:0}), [filtered]);
  const rate = Number(overheadRate);
  const validRate = overheadRate.trim() !== "" && Number.isFinite(rate) && rate >= 0;
  const overhead = Math.round(totals.hours * rate * 100) / 100;
  const net = totals.hoursProfit - overhead;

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
    <header><div><p>Frontline Pro Services</p><h1>{profitView ? "FedEx Gross Profit" : "Approved Invoices"}</h1></div><nav><a href={profitView ? "/approved-invoices" : "/approved-invoices?view=profit"}>{profitView ? "Approved Invoices" : "Gross Profit"}</a><a href="/invoice-creator">New Invoice</a><a href="/fedex-tracker">Back to Tracker</a></nav></header>
    <section className="archiveWrap">
      {profitView ? <section className="runningTotals">
        <div className="profitFilters">
          <label>Tracking number<input value={tracking} onChange={event => setTracking(event.target.value)} placeholder="Enter exact tracking number" /></label>
          <label>Approval period<select value={period} onChange={event => selectPeriod(event.target.value)}><option value="all">All time</option><option value="month">Month to date</option><option value="year">Year to date</option><option value="custom">Custom dates</option></select></label>
          <label>From<input type="date" value={from} onChange={event => {setPeriod("custom");setFrom(event.target.value);}} /></label>
          <label>Through<input type="date" value={to} min={from || undefined} onChange={event => {setPeriod("custom");setTo(event.target.value);}} /></label>
          <button type="button" onClick={() => {setTracking("");selectPeriod("all");}}>Clear filters</button>
        </div>
        <p>{filtered.length} of {records.length} approved invoices shown · All-time invoiced income: <strong>{money(overallIncome)}</strong></p>
        {(from || to) && <small>Date ranges use Pacific approval dates. Invoices without a recorded approval date appear in All time only.</small>}
        {from && to && from > to && <p role="alert">Choose a Through date on or after the From date.</p>}
      </section> : <div className="archiveTools"><div><strong>{filtered.length}</strong><span> approved invoices</span></div><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoice, location, or tracking number" /></div>}
      {message && <p className="message">{message}</p>}
      {filtered.length > 0 && <section className="runningTotals" aria-label="Approved invoice running totals">
        <h2>Running totals {profitView ? "for invoices shown" : query.trim() ? "for search results" : "for all approved invoices"}</h2>
        <p><strong>Approved invoice income: {money(totals.income)}</strong> · Invoiced, not necessarily collected.{totals.missingIncome > 0 && ` ${totals.missingIncome} missing invoice totals.`}</p>
        <p>Estimated profit saved: <strong>{totals.withProfit ? money(totals.knownProfit) : "Not recorded"}</strong> across {totals.withProfit} of {filtered.length} invoices.</p>
        <p>Full costing available for {totals.complete} of {filtered.length} invoices. Invoices without a saved breakdown are excluded from the figures below.</p>
        {totals.complete > 0 && <dl>
          <div><dt>Income with full costing</dt><dd>{money(totals.costedIncome)}</dd></div>
          <div><dt>Wages</dt><dd>{money(totals.wages)}</dd></div>
          <div><dt>Employer taxes</dt><dd>{money(totals.taxes)}</dd></div>
          <div><dt>Parts at cost</dt><dd>{money(totals.parts)}</dd></div>
          <div><dt>Total estimated costs</dt><dd>{money(totals.wages + totals.taxes + totals.parts)}</dd></div>
          <div><dt>Estimated gross profit</dt><dd>{money(totals.profit)}{totals.costedIncome > 0 ? ` (${(100 * totals.profit / totals.costedIncome).toFixed(1)}%)` : ""}</dd></div>
        </dl>}
        {profitView && <section className="overheadTotals" aria-label="Overhead and net profit">
          <h2>Overhead and estimated net profit</h2>
          <label>Overhead per hour ($) <input type="number" min="0" step="0.01" value={overheadRate} onChange={event => setOverheadRate(event.target.value)} /></label>
          <p>Based on {totals.withHours} of {filtered.length} invoices shown with saved work hours and profit. Regular and overtime hours each count once.</p>
          <dl>
            <div><dt>Total saved work hours</dt><dd>{totals.withHours ? totals.hours.toLocaleString("en-US", {maximumFractionDigits: 4}) : "Not recorded"}</dd></div>
            <div><dt>A · Estimated gross profit</dt><dd>{totals.withHours ? money(totals.hoursProfit) : "—"}</dd></div>
            <div><dt>B · Hours × overhead rate</dt><dd>{totals.withHours && validRate ? money(overhead) : "—"}</dd></div>
            <div><dt>C · Estimated net profit (A − B)</dt><dd>{totals.withHours && validRate ? money(net) : "—"}</dd></div>
            <div><dt>Estimated net margin</dt><dd>{totals.withHours && validRate && totals.hoursIncome > 0 ? (100 * net / totals.hoursIncome).toFixed(1) + "%" : "—"}</dd></div>
          </dl>
        </section>}
      </section>}
      {profitView ? <div className="profitSheet"><table>
        <thead><tr>{["Tracking #","Location","Invoice #","Approved","Income","Wages","Employer taxes","Parts","Total costs","Est. profit","Margin","Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{filtered.map(record => {
          const costs = record.costingTotals;
          const profit = record.invoice.estimatedGrossProfit;
          const revenue = invoiceAmount(record);
          return <tr key={record.id}>
            <th scope="row">{record.invoice.tracking || "—"}</th><td>{record.invoice.location || "—"}</td><td>{record.invoice.invoiceNumber || "—"}</td><td>{approvalDate(record) || "—"}</td>
            <td>{revenue == null ? "—" : money(revenue)}</td><td>{costs ? money(costs.wages) : "—"}</td><td>{costs ? money(costs.taxes) : "—"}</td><td>{costs ? money(costs.parts) : "—"}</td><td>{costs ? money(costs.wages + costs.taxes + costs.parts) : "—"}</td><td>{profit ? money(profit.amount) : "—"}</td><td>{profit?.margin == null ? "—" : profit.margin.toFixed(1) + "%"}</td>
            <td><a href={`/invoice-creator?invoice=${encodeURIComponent(record.id)}&editProfit=1`} aria-label={`Edit profit for tracking ${record.invoice.tracking || record.invoice.invoiceNumber || record.id}`}>Edit profit</a></td>
          </tr>;
        })}</tbody>
      </table>{!message && !filtered.length && <p className="empty">No approved invoices match these filters.</p>}</div> : <div className="invoiceList">
        {filtered.map((record) => {
          const approval = record.reviewers?.find((reviewer) => reviewer.decision === "approved");
          return <article key={record.id}>
            <div><h2>{record.invoice.location || "No location"} · {record.invoice.tracking || "No tracking number"}</h2><p>Invoice {record.invoice.invoiceNumber || "not entered"} · Revision {record.revision} · {record.invoice.totals?.grand || "$0.00"}</p><p>{record.invoice.completed || new Date(record.updatedAt).toLocaleDateString()} · {record.invoice.category || "Job type not entered"}</p><p>Technicians: {record.invoice.technicians || "Not entered"}</p>{record.invoice.estimatedGrossProfit && <p>Estimated gross profit: <strong>{money(record.invoice.estimatedGrossProfit.amount)}</strong>{record.invoice.estimatedGrossProfit.margin != null ? ` (${record.invoice.estimatedGrossProfit.margin}%)` : ""}</p>}{approval && <small>{approval.name || "Reviewer"}: approved</small>}</div>
            <div className="rowActions"><a href={`/invoice-creator?invoice=${encodeURIComponent(record.id)}`}>View Invoice</a><button disabled={sendingId === record.id} onClick={() => void emailCopy(record)}>{sendingId === record.id ? "Sending…" : "Email Me Copy"}</button></div>
          </article>;
        })}
        {!message && !filtered.length && <p className="empty">No approved invoices match your search.</p>}
      </div>}
    </section>
    <style jsx>{`
      .overheadTotals{border-top:1px solid #cbd8e4;padding-top:14px;margin-top:14px}.overheadTotals input{padding:7px;border:1px solid #b9c9d8;border-radius:8px;width:100px;font:inherit}
      .profitFilters{display:flex;flex-wrap:wrap;gap:12px;align-items:end}.profitFilters label{display:grid;gap:5px;font-weight:700}.profitFilters input,.profitFilters select,.profitFilters button{padding:9px;border:1px solid #b9c9d8;border-radius:8px;font:inherit}.profitFilters button{cursor:pointer}.profitSheet{overflow:auto;border:1px solid #cbd8e4;border-radius:12px;background:white}.profitSheet table{border-collapse:collapse;width:100%;white-space:nowrap}.profitSheet th,.profitSheet td{padding:10px;border-bottom:1px solid #dbe5ee;text-align:left}.profitSheet thead{background:#143f68;color:white}.profitSheet td:nth-child(n+5){text-align:right;font-variant-numeric:tabular-nums}.archivePage nav{flex-wrap:wrap}
      .runningTotals{padding:16px 18px;margin-bottom:18px;background:white;border:1px solid #cbd8e4;border-radius:14px}.runningTotals h2{font-size:19px;margin:0 0 8px;color:#143f68}.runningTotals dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}.runningTotals dd{margin:4px 0 0;font-weight:800}
      .archivePage{min-height:100vh;background:#edf3f7;color:#172b3d;font:15px Arial,sans-serif}header{background:linear-gradient(110deg,#32105f,#4a148c);color:white;padding:20px max(18px,calc((100% - 1100px)/2));display:flex;justify-content:space-between;align-items:center;gap:16px}header p{margin:0 0 4px;text-transform:uppercase;letter-spacing:2px;font-size:11px;font-weight:800}h1{margin:0}nav{display:flex;gap:10px}nav a,.rowActions a,.rowActions button{border:0;border-radius:9px;padding:11px 15px;font-weight:800;text-decoration:none;cursor:pointer}nav a{background:white;color:#4a148c}.archiveWrap{max-width:1100px;margin:auto;padding:28px 16px 70px}.archiveTools{display:flex;justify-content:space-between;align-items:center;gap:18px;margin-bottom:18px}.archiveTools strong{font-size:30px;color:#143f68}.archiveTools input{width:min(480px,100%);padding:13px;border:1px solid #b9c9d8;border-radius:10px;font:inherit}.message,.empty{padding:16px;border-radius:10px;background:white;color:#60758a}.invoiceList{display:grid;gap:12px}.invoiceList article{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:18px;background:white;border:1px solid #cbd8e4;border-radius:14px;box-shadow:0 4px 15px #1734530c}.invoiceList h2{margin:0 0 7px;color:#143f68;font-size:19px}.invoiceList p{margin:4px 0;color:#60758a}.invoiceList small{display:block;margin-top:7px;color:#08785c;font-weight:800}.rowActions{display:flex;gap:8px}.rowActions a{background:#1670ad;color:white}.rowActions button{background:#e7f1fa;color:#143f68}.rowActions button:disabled{opacity:.6;cursor:wait}@media(max-width:700px){header,.archiveTools,.invoiceList article{align-items:stretch;flex-direction:column}.archiveTools input{width:100%}.rowActions{flex-direction:column}.rowActions a,.rowActions button{text-align:center}}
    `}</style>
  </main>;
}
