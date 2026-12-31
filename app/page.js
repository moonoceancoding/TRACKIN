'use client';
import { useEffect, useState } from 'react';
import { db } from '../lib/db';

const CATS = {
  expense: ['Food & Dining','Groceries','Transportation','Fuel','Shopping','Housing & Rent','Electricity & Utilities','Internet & Mobile','Healthcare','Education','Entertainment','Travel','Personal Care','Subscriptions','Investments','Family','Miscellaneous'],
  income: ['Salary','Freelancing','Business','Interest','Dividends','Refunds','Gifts','Other Income'],
  transfer: ['Transfer'],
  investment: ['SIP','Stocks','Mutual Fund','Gold','Other Investment'],
};
const PAY = ['UPI','Cash','Debit card','Credit card','Bank transfer','Other'];
const FIELDS = ['date','type','category','subcategory','description','payment_method','account','notes','tags'];
const inr = p => (p / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const today = () => new Date().toLocaleDateString('en-CA');
const blank = () => ({ id: null, type: 'expense', amount: '', date: today(), category: CATS.expense[0], subcategory: '', description: '', payment_method: 'UPI', account: '', notes: '', tags: '' });
const sum = (rows, type) => rows.reduce((t, r) => r.type === type ? t + r.amount_paise : t, 0);

export default function App() {
  const [session, setSession] = useState();
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <main>Loading…</main>;
  return session ? <Dashboard /> : <Login />;
}

function Login() {
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    const { error } = await db.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) setError(error.message);
  }
  function report() {
    const esc = v => String(v ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const name = new Date(month + '-01T00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const w = window.open('', '_blank');
    if (!w) return setMsg('Allow pop-ups to open the report.');
    const cards = [['Income', income], ['Expenses', expense], ['Investments', invested], ['Unallocated', income - expense - invested]];
    w.document.write(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TRACKIN ${name}</title>
<style>body{font:14px system-ui,sans-serif;color:#141a2e;max-width:800px;margin:auto;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font:700 28px Georgia,serif;letter-spacing:.15em;border-bottom:3px solid #b98f45;padding-bottom:8px}h2{font:700 19px Georgia,serif;color:#8a6728}
.c{display:grid;grid-template-columns:1fr 1fr;gap:8px}.c div{background:#f7f2e6;padding:12px;border-radius:8px}.c b{display:block;font-size:20px}
table{width:100%;border-collapse:collapse}th{background:#141a2e;color:#f0d79a;text-align:left}th,td{padding:7px;border-bottom:1px solid #ddd}td:last-child,th:last-child{text-align:right;white-space:nowrap}
button{padding:10px 18px}@media print{button{display:none}}</style>
<button onclick="print()">Print / Save as PDF</button><h1>TRACKIN</h1><p>Monthly report: ${name}</p>
<div class="c">${cards.map(([k, v]) => `<div>${k}<b>${inr(v)}</b></div>`).join('')}</div>
<h2>Spending by category</h2><table><tr><th>Category</th><th>Share</th><th>Amount</th></tr>${byCat.map(([c, v]) => `<tr><td>${esc(c)}</td><td>${(v / expense * 100).toFixed(1)}%</td><td>${inr(v)}</td></tr>`).join('')}</table>
<h2>Transactions (${inMonth.length})</h2><table><tr><th>Date</th><th>Details</th><th>Type</th><th>Amount</th></tr>${inMonth.map(r => `<tr><td>${r.date.split('-').reverse().join('/')}</td><td>${esc(r.description || r.category)}<br><small>${esc(r.category)}</small></td><td>${r.type}</td><td>${inr(r.amount_paise)}</td></tr>`).join('')}</table>`);
    w.document.close();
  }

  return <main className="login"><h1>TRACKIN</h1><p>Track Every Rupee. Understand Every Move.</p>
    <form onSubmit={submit}>
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password" required />
      <button>Sign in</button>
      {error && <p role="alert">{error}</p>}
    </form></main>;
}

function Dashboard() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(blank);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState('Loading…');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('add');

  async function load() {
    let all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('transactions').select('*').order('date', { ascending: false }).order('id').range(from, from + 999);
      if (error) return setMsg('Could not load: ' + error.message);
      all = all.concat(data);
      if (data.length < 1000) break;
    }
    setRows(all); setMsg('');
  }
  useEffect(() => { load(); }, []);

  const set = e => {
    const { name, value } = e.target;
    setForm(f => ({ ...f, [name]: value, ...(name === 'type' && { category: CATS[value][0] }) }));
  };

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const m = form.amount.trim().match(/^(\d{1,11})(?:\.(\d{1,2}))?$/);
    const paise = m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : 0;
    if (!paise) return setMsg('Enter an amount above zero, with at most 2 decimals.');
    setBusy(true);
    const id = form.id || crypto.randomUUID();
    if (!form.id) setForm(f => ({ ...f, newId: f.newId || id }));
    const rec = { id: form.id || form.newId || id, amount_paise: paise };
    FIELDS.forEach(k => rec[k] = form[k]);
    const { error } = await db.from('transactions').upsert(rec);
    setBusy(false);
    if (error) return setMsg('Not saved: ' + error.message);
    setForm(f => ({ ...blank(), date: f.date, type: f.type, category: f.category, payment_method: f.payment_method })); await load(); setMsg('Transaction saved.');
  }

  async function remove(r) {
    if (!confirm(`Delete ${inr(r.amount_paise)} (${r.category})?`)) return;
    const { error } = await db.from('transactions').delete().eq('id', r.id);
    if (error) return setMsg('Not deleted: ' + error.message);
    await load(); setMsg('Transaction deleted.');
  }

  function exportCsv() {
    const cell = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [['id', 'amount', ...FIELDS], ...rows.map(r => [r.id, (r.amount_paise / 100).toFixed(2), ...FIELDS.map(k => r[k])])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.map(l => l.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = 'trackin.csv'; a.click();
  }

  const inMonth = rows.filter(r => r.date.startsWith(month));
  const income = sum(inMonth, 'income'), expense = sum(inMonth, 'expense'), invested = sum(inMonth, 'investment');
  const shown = inMonth.filter(r => (!type || r.type === type) &&
    `${r.category} ${r.description} ${r.payment_method} ${r.tags}`.toLowerCase().includes(query.toLowerCase()));
  const byCat = CATS.expense.map(c => [c, sum(inMonth.filter(r => r.category === c), 'expense')]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const stats = [['Balance (all time)', inr(sum(rows, 'income') - sum(rows, 'expense') - sum(rows, 'investment'))], ['Income', inr(income)], ['Expenses', inr(expense)], ['Investments', inr(invested)], ['Unallocated this month', inr(income - expense - invested)], ['Transactions', inMonth.length]];

  return <main className={`app ${tab}`}>
    <header><h1>TRACKIN</h1>
      <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} aria-label="Month" />
      <button onClick={report}>Report</button>
      <button onClick={exportCsv}>CSV</button>
      <button onClick={() => db.auth.signOut()}>Sign out</button></header>
    <p role="status">{msg}</p>
    <section className="stats">{stats.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</section>
    <div className="grid">
      <form onSubmit={save}>
        <h2>{form.id ? 'Edit transaction' : 'Add transaction'}</h2>
        <select name="type" value={form.type} onChange={set} aria-label="Type">{Object.keys(CATS).map(t => <option key={t}>{t}</option>)}</select>
        <input name="amount" value={form.amount} onChange={set} inputMode="decimal" placeholder="Amount (₹)" required />
        <input name="date" type="date" value={form.date} onChange={set} required />
        <select name="category" value={form.category} onChange={set} aria-label="Category">{CATS[form.type].map(c => <option key={c}>{c}</option>)}</select>
        <input name="description" value={form.description || ''} onChange={set} placeholder="Description" />
        <select name="payment_method" value={form.payment_method} onChange={set} aria-label="Payment method">{PAY.map(p => <option key={p}>{p}</option>)}</select>
        <details><summary>More details</summary>
          {['subcategory', 'account', 'notes', 'tags'].map(k => <input key={k} name={k} value={form[k] || ''} onChange={set} placeholder={k[0].toUpperCase() + k.slice(1)} />)}
        </details>
        <button disabled={busy}>{busy ? 'Saving…' : 'Save transaction'}</button>
        {form.id && <button type="button" onClick={() => setForm(blank())}>Cancel</button>}
      </form>
      <section className="cats">
        <h2>Spending by category</h2>
        {byCat.length ? byCat.map(([c, v]) => <div key={c} className="bar"><span>{c}: {inr(v)}</span><progress max={expense} value={v} /></div>) : <p>No expenses this month.</p>}
      </section>
      <section className="history">
        <h2>Transactions</h2>
        <input placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
        <select value={type} onChange={e => setType(e.target.value)} aria-label="Filter type"><option value="">All types</option>{Object.keys(CATS).map(t => <option key={t}>{t}</option>)}</select>
        <ul>{shown.map(r => <li key={r.id}>
          <span><b>{r.description || r.category}</b><small>{r.date}, {r.category}, {r.type}</small></span>
          <strong className={r.type}>{inr(r.amount_paise)}</strong>
          <button onClick={() => { setForm({ ...blank(), ...r, amount: (r.amount_paise / 100).toFixed(2) }); setTab('add'); }}>Edit</button>
          <button onClick={() => remove(r)}>Delete</button></li>)}</ul>
        {!shown.length && <p>No transactions to show.</p>}
      </section>
    </div>
    <nav>{[['add', 'Add'], ['summary', 'Summary'], ['list', 'History']].map(([k, v]) => <button key={k} aria-current={tab === k} onClick={() => setTab(k)}>{v}</button>)}</nav>
  </main>;
}

