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
const total = text => {
  const t = text.replace(/[\s,]/g, '').replace(/−/g, '-');
  if (!/^\d{1,9}(\.\d{1,2})?([+-]\d{1,9}(\.\d{1,2})?)*$/.test(t)) return 0;
  return t.match(/[+-]?[\d.]+/g).reduce((a, n) => a + Math.round(Number(n) * 100), 0);
};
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
  const [peek, setPeek] = useState(false);
  const [trends, setTrends] = useState(false);
  const [vs, setVs] = useState('');
  const [budgets, setBudgets] = useState({});
  useEffect(() => { db.auth.getUser().then(({ data }) => setBudgets(data.user?.user_metadata?.budgets || {})); }, []);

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
    const paise = total(form.amount);
    if (paise <= 0) return setMsg('Enter an amount or a sum like 120+45-20, with a result above zero.');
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

  const inMonth = rows.filter(r => r.date.startsWith(month));
  const income = sum(inMonth, 'income'), expense = sum(inMonth, 'expense'), invested = sum(inMonth, 'investment');
  const shown = inMonth.filter(r => (!type || r.type === type) &&
    `${r.category} ${r.description} ${r.payment_method} ${r.tags}`.toLowerCase().includes(query.toLowerCase()));
  const byCat = CATS.expense.map(c => [c, sum(inMonth.filter(r => r.category === c), 'expense')]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  const stats = [['Balance', inr(income - expense - invested)], ['Income', inr(income)], ['Expenses', inr(expense)], ['Transactions', inMonth.length]];
  const spent = c => sum(inMonth.filter(r => r.category === c), 'expense');
  const budgetCats = CATS.expense.filter(c => budgets[c] || spent(c)).sort((x, y) => spent(y) - spent(x));
  const level = c => !budgets[c] ? '' : spent(c) > budgets[c] ? 'over' : spent(c) >= budgets[c] * 0.8 ? 'near' : '';
  const alerts = CATS.expense.filter(level).map(c => `${c}: ${Math.round(spent(c) / budgets[c] * 100)}%`);
  const months = [5, 4, 3, 2, 1, 0].map(i => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1 - i, 1).toLocaleDateString('en-CA').slice(0, 7); });
  const trend = months.map(key => { const list = rows.filter(r => r.date.startsWith(key)); return { key, inc: sum(list, 'income'), out: sum(vs ? list.filter(r => r.category === vs) : list, 'expense') }; });
  const top = Math.max(1, ...trend.flatMap(t => [t.inc, t.out]));

  async function saveBudgets(e) {
    e.preventDefault();
    const next = {};
    for (const [c, v] of new FormData(e.target)) if (Number(v) > 0) next[c] = Math.round(Number(v) * 100);
    const { error } = await db.auth.updateUser({ data: { budgets: next } });
    if (error) return setMsg('Budgets not saved: ' + error.message);
    setBudgets(next); setMsg('Budgets saved.');
  }


  async function report() {
    try {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const rs = p => 'Rs. ' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
      const name = new Date(month + '-01T00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const pdf = new jsPDF();
      pdf.setFontSize(22); pdf.text('TRACKIN', 14, 18);
      pdf.setFontSize(11); pdf.text(`Monthly report: ${name}`, 14, 26);
      const table = (head, body) => autoTable(pdf, { head: [head], body, startY: pdf.lastAutoTable ? pdf.lastAutoTable.finalY + 8 : 32,
        headStyles: { fillColor: [20, 26, 46], textColor: [240, 215, 154] }, columnStyles: { [head.length - 1]: { halign: 'right' } } });
      table(['Summary', 'Amount'], [['Income', rs(income)], ['Expenses', rs(expense)], ['Investments', rs(invested)], ['Unallocated', rs(income - expense - invested)]]);
      if (byCat.length) table(['Category', 'Share', 'Amount'], byCat.map(([c, v]) => [c, (v / expense * 100).toFixed(1) + '%', rs(v)]));
      table(['Date', 'Details', 'Category', 'Type', 'Amount'], inMonth.map(r => [r.date.split('-').reverse().join('/'), r.description || '', r.category, r.type, rs(r.amount_paise)]));
      pdf.save(`TRACKIN-${month}.pdf`);
    } catch (e) { setMsg('Could not create the report: ' + e.message); }
  }

  return <main className={`app ${tab}`}>
    <header><h1>TRACKIN</h1>
      <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} onClick={e => { try { e.target.showPicker(); } catch {} }} aria-label="Month" />
      <button onClick={() => setTrends(true)}>Trends</button>
      <button onClick={report}>Report</button>
      <button onClick={() => db.auth.signOut()}>Sign out</button></header>
    <p role="status">{msg}</p>
    {alerts.length > 0 && <p className="warn">⚠ Budget: {alerts.join(', ')}</p>}
    <section className="stats">{stats.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}
      <button className="peek" onClick={() => setPeek(!peek)}>{peek ? `All time: ${inr(sum(rows, 'income') - sum(rows, 'expense') - sum(rows, 'investment'))}` : 'Show all-time balance'}</button></section>
    <div className="grid">
      <form onSubmit={save}>
        <h2>{form.id ? 'Edit transaction' : 'Add transaction'}</h2>
        <select name="type" value={form.type} onChange={set} aria-label="Type">{Object.keys(CATS).map(t => <option key={t}>{t}</option>)}</select>
        <input name="amount" value={form.amount} onChange={set} inputMode="decimal" placeholder="Amount (₹), e.g. 120+45" required />
        <div className="ops">{['+', '-'].map(op => <button type="button" key={op} aria-label={op === '+' ? 'Add' : 'Subtract'} onClick={e => { setForm(f => ({ ...f, amount: f.amount + op })); e.target.closest('form').elements.amount.focus(); }}>{op === '+' ? '+' : '−'}</button>)}
          <output>{/\d[+-]/.test(form.amount) && total(form.amount) > 0 ? `= ${inr(total(form.amount))}` : ''}</output></div>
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
        <h2>Spending and budgets</h2>
        {budgetCats.length ? budgetCats.map(c => <div key={c} className={`bar ${level(c)}`}>
          <span>{c}: {inr(spent(c))}{budgets[c] ? ` of ${inr(budgets[c])}` : ''}{level(c) === 'over' ? ' (over budget)' : level(c) === 'near' ? ' (close)' : ''}</span>
          <progress max={budgets[c] || expense || 1} value={spent(c)} /></div>) : <p>No expenses this month.</p>}
        <details><summary>Set monthly budgets (₹)</summary>
          <form key={JSON.stringify(budgets)} onSubmit={saveBudgets} className="budgets">
            {CATS.expense.map(c => <label key={c}>{c}<input name={c} type="number" min="0" step="0.01" inputMode="decimal" defaultValue={budgets[c] ? budgets[c] / 100 : ''} /></label>)}
            <button>Save budgets</button>
          </form></details>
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
    {trends && <div className="overlay"><section>
      <button onClick={() => setTrends(false)}>Close</button>
      <h2>Last 6 months</h2>
      <select value={vs} onChange={e => setVs(e.target.value)} aria-label="Compare with"><option value="">Income vs all expenses</option>{CATS.expense.map(c => <option key={c} value={c}>Income vs {c}</option>)}</select>
      <div className="chart">{trend.map(t => <div key={t.key}><div><i style={{ height: `${t.inc / top * 100}%` }} /><i style={{ height: `${t.out / top * 100}%` }} /></div><small>{new Date(t.key + '-01T00:00').toLocaleDateString('en-IN', { month: 'short' })}</small></div>)}</div>
      <table><thead><tr><th>Month</th><th>Income (green)</th><th>Spent (red)</th></tr></thead><tbody>{trend.map(t => <tr key={t.key}><td>{t.key}</td><td>{inr(t.inc)}</td><td>{inr(t.out)}</td></tr>)}</tbody></table>
    </section></div>}
    <nav>{[['add', 'Add'], ['summary', 'Summary'], ['list', 'History']].map(([k, v]) => <button key={k} aria-current={tab === k} onClick={() => setTab(k)}>{v}</button>)}</nav>
  </main>;
}
