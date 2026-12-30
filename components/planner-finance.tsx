'use client';

import { useState } from 'react';
import { locales } from '@/lib/i18n';
import { isSavingEntry, savingProjection, savingsLedger } from '@/lib/life-planner';
import { entryTitle } from '@/lib/model';
import type { PlannerState } from '@/lib/planner-schema';
import { AddButton, changeList, Empty, EntryJump, EntryOptions, integer, optional, PlannerDate, PlannerForm, PlannerPage, PlannerPanel, RecordActions, value, type PlannerProps } from './planner-ui';

type Deposit = PlannerState['deposits'][number];
type Target = PlannerState['savingGoals'][number];
const maxMoney = Number.MAX_SAFE_INTEGER;

export default function Finance({ props }: { props: PlannerProps }) {
  const { entries, state, lang, t, p, today, busy, open, commit } = props;
  const [selected, select] = useState('');
  const [target, setTarget] = useState<Target>();
  const [deposit, setDeposit] = useState<Deposit>();
  const [rows, setRows] = useState<{ id: string; entryId: string; amount: number | '' }[]>([]);
  const [badAllocation, setBadAllocation] = useState(false);
  const [filter, setFilter] = useState('');
  const [simulateFromZero, setSimulateFromZero] = useState<string | null>(null);
  const options = entries.filter(isSavingEntry);
  const ledger = savingsLedger(state.deposits);
  const allocatedPercent = ledger.total ? Number(ledger.allocated * 10000n / ledger.total) / 100 : 0;
  const money = new Intl.NumberFormat(locales[lang], { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
  const format = (value: bigint | null) => value === null ? '—' : money.format(value);
  const targets = options.map(entry => {
    const override = state.savingGoals.find(item => item.entryId === entry.id);
    const amount = override ? override.amount : entry.data.price_idr ?? entry.data.budget_idr ?? null;
    return { entry, override, amount, date: override ? override.date : entry.data.target_date ?? null,
      category: override?.category || entry.data.category || t(entry.kind), saved: ledger.allocations.get(entry.id) ?? null };
  });
  const known = targets.filter(item => item.amount != null);
  const visible = targets.filter(item => selected === item.entry.id || (item.override || item.amount != null || item.saved != null) &&
    (!filter || item.category === filter));
  const cost = known.length ? known.reduce((total, item) => total + BigInt(item.amount ?? 0), 0n) : null;
  const breakdown = new Map<string, bigint>();
  for (const item of known) breakdown.set(item.category, (breakdown.get(item.category) ?? 0n) + BigInt(item.amount ?? 0));

  function editDeposit(item: Deposit) {
    setBadAllocation(false);
    setRows(item.allocations.map(row => ({ ...row, id: crypto.randomUUID() })));
    setDeposit(item);
  }
  function saveDeposit(data: FormData) {
    if (!deposit) return;
    const amount = Number(value(data, 'amount'));
    const allocations = rows.flatMap(row => row.entryId && row.amount !== '' ? [{ entryId: row.entryId, amount: row.amount }] : []);
    if (!Number.isSafeInteger(amount) || amount <= 0 || allocations.length !== rows.length ||
      new Set(allocations.map(row => row.entryId)).size !== allocations.length ||
      allocations.some(row => !Number.isSafeInteger(row.amount) || row.amount <= 0) ||
      allocations.reduce((sum, row) => sum + BigInt(row.amount), 0n) > BigInt(amount)) {
      setBadAllocation(true);
      return;
    }
    const item = { ...deposit, date: value(data, 'date'), note: value(data, 'note'), amount, allocations };
    void commit({ deposits: changeList(state.deposits, item) }, 'finance', deposit.amount ? 'updated' : 'recorded').then(ok => { if (ok) setDeposit(undefined); });
  }

  return <>
    <PlannerPanel title={p('finance')} action={<AddButton name={p('newFund')} disabled={busy} onClick={() => editDeposit({
      id: crypto.randomUUID(), date: today, amount: 0, note: '', allocations: [],
    })} />}>
      <p className="planner-meta">{p('savingRule')}</p>
      <dl className="planner-stats">
        <div><dt>{p('totalTargets')}</dt><dd>{format(cost)}</dd></div>
        <div><dt>{p('deposit')}</dt><dd>{format(state.deposits.length ? ledger.total : null)}</dd></div>
        <div><dt>{p('unallocated')}</dt><dd>{format(state.deposits.length ? ledger.available : null)}</dd></div>
      </dl>
      {state.deposits.length > 0 && <div className="planner-progress">
        <progress value={allocatedPercent} max={100} aria-label={p('allocate')} />
        <span>{p('allocate')} · {format(ledger.allocated)}</span>
      </div>}
      {breakdown.size > 0 && <details><summary>{t('category')}</summary><ul className="planner-inline-list">
        {[...breakdown].map(([category, amount]) => <li key={category}>{category} · {format(amount)}</li>)}
      </ul></details>}
    </PlannerPanel>
    <PlannerPanel title={p('targets')}>
      <div className="planner-fields">
        <label>{p('matching')}<select value={selected} onChange={event => select(event.target.value)}>
          <EntryOptions entries={options} {...{ lang, p }} /></select></label>
        <label>{t('category')}<select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">{t('all')}</option>
          {[...new Set(targets.map(item => item.category))].sort().map(category => <option key={category}>{category}</option>)}</select></label>
      </div>
      {visible.length ? <ul className="planner-records">{visible.map(({ entry, date, amount, category, saved }) => {
        const recorded = entry.data.saved_idr ?? null;
        const balance = saved ?? (state.deposits.length ? 0n : null);
        const cost = amount == null ? null : BigInt(amount);
        const projection = savingProjection(cost, balance, today, date);
        const simulation = date && date >= today && amount != null && amount > 0 && balance == null;
        const monthly = simulation && simulateFromZero === entry.id ? savingProjection(cost, 0n, today, date).monthly : projection.monthly;
        return <li key={entry.id}>
          <strong><EntryJump {...{ entry, lang, open }} /></strong>
          <p className="planner-meta">{category} {date && <>· <PlannerDate date={date} lang={lang} />{date < today && projection.remaining !== 0n && <> · {p('overdue')}</>}</>}</p>
          <dl className="planner-stats">
            <div><dt>{p('targetAmount')}</dt><dd>{format(amount == null ? null : BigInt(amount))}</dd></div>
            <div><dt>{p('allocate')}</dt><dd>{format(saved ?? (state.deposits.length ? 0n : null))}</dd></div>
            <div><dt>{p('remaining')}</dt><dd>{format(projection.remaining)}</dd></div>
            <div><dt>{p('estimatedMonth')}</dt><dd>{format(monthly)}</dd></div>
          </dl>
          {recorded != null && <p className="planner-meta">{p('previousBalance')} · {format(BigInt(recorded))}</p>}
          {projection.progress != null && <div className="planner-progress"><progress aria-label={t('progressLabel')} value={projection.progress} max={100} /><span>{projection.progress}%</span></div>}
          <div className="planner-actions">
            {simulation && <button type="button" className="text-link" aria-pressed={simulateFromZero === entry.id}
              onClick={() => setSimulateFromZero(simulateFromZero === entry.id ? null : entry.id)}>{p('simulateZero')}</button>}
            <button type="button" className="text-link" disabled={busy} onClick={() => setTarget({ entryId: entry.id, amount, date, category })}>{t('edit')}</button>
          </div>
        </li>;
      })}</ul> : <Empty p={p} />}
    </PlannerPanel>
    <PlannerPanel title={p('history')}>
      {state.deposits.length ? <PlannerPage rows={[...state.deposits].sort((a, b) => b.date.localeCompare(a.date))} p={p}>
        {page => <ul className="planner-records">{page.map(item => <li key={item.id}>
        <strong>{format(BigInt(item.amount))}</strong><p className="planner-meta"><PlannerDate date={item.date} lang={lang} /></p>
        {item.note && <p className="preserved">{item.note}</p>}
        <ul className="planner-inline-list">{item.allocations.map(row => {
          const entry = options.find(option => option.id === row.entryId);
          return <li key={row.entryId}>{entry ? entryTitle(entry.data, lang) : p('noLink')} · {format(BigInt(row.amount))}</li>;
        })}</ul>
        <RecordActions {...{ t, p, busy }} edit={() => editDeposit(item)} remove={() => void commit({ deposits: state.deposits.filter(row => row.id !== item.id) }, 'finance', 'removed')} />
        </li>)}</ul>}
      </PlannerPage> : <Empty p={p} />}
    </PlannerPanel>
    {target && <PlannerForm title={p('targets')} {...{ t, busy }} close={() => setTarget(undefined)} submit={data => {
      const item = { ...target, amount: integer(data, 'amount'), date: optional(data, 'date'), category: value(data, 'category') };
      void commit({ savingGoals: [...state.savingGoals.filter(row => row.entryId !== target.entryId), item] }, 'finance', 'updated').then(ok => { if (ok) setTarget(undefined); });
    }}>
      <label>{p('targetAmount')}<input name="amount" type="number" min={0} max={maxMoney} step={1} defaultValue={target.amount ?? ''} /></label>
      <label>{p('endDate')}<input name="date" type="date" defaultValue={target.date ?? ''} /></label>
      <label>{t('category')}<input name="category" maxLength={100} defaultValue={target.category} /></label>
    </PlannerForm>}
    {deposit && <PlannerForm title={deposit.amount ? t('edit') : p('newFund')} {...{ t, busy }} close={() => setDeposit(undefined)}
      changed={rows.length !== deposit.allocations.length || rows.some((row, index) => row.entryId !== deposit.allocations[index]?.entryId)}
      submit={saveDeposit}>
      <label>{p('targetAmount')}<input name="amount" type="number" min={1} max={maxMoney} step={1} required defaultValue={deposit.amount || ''} /></label>
      <label>{p('date')}<input name="date" type="date" required max={today} defaultValue={deposit.date} /></label>
      <label>{t('notes')}<input name="note" maxLength={300} defaultValue={deposit.note} /></label>
      <fieldset className="planner-form"><legend>{p('allocate')}</legend>
        {rows.map(row => <div className="planner-fields" key={row.id}>
          <label>{p('matching')}<select value={row.entryId} required onChange={event => setRows(rows.map(item => item.id === row.id ? { ...item, entryId: event.target.value } : item))}>
            <EntryOptions entries={options} {...{ lang, p }} required /></select></label>
          <label>{p('targetAmount')}<input type="number" min={1} max={maxMoney} step={1} required value={row.amount}
            onChange={event => setRows(rows.map(item => item.id === row.id ? { ...item, amount: event.target.value ? event.target.valueAsNumber : '' } : item))} /></label>
          <button className="text-link" type="button" onClick={() => setRows(rows.filter(item => item.id !== row.id))}>{t('remove')}</button>
        </div>)}
        <AddButton name={p('allocate')} disabled={rows.length >= 200} onClick={() => setRows([...rows, { id: crypto.randomUUID(), entryId: '', amount: '' }])} />
      </fieldset>
      {badAllocation && <p role="alert">{p('allocationLimit')}</p>}
    </PlannerForm>}
  </>;
}
