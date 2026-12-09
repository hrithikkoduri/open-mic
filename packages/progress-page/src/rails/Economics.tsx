// Token economics: where the run's money and tokens went. Overall first, then round by round, then test by test.
// Your agent's spending is kept apart from the testing's own: the first is what a conversation with the agent costs
// anywhere, the second exists only because it is being tested.
import { useEffect, useState } from "react";
import { add, cachedShare, changeOf, dollars, fixEffect, percent, ROLE_LABEL, roundSpend, sent, spendOf, TESTING, testSpend, tokens, type Role } from "../economics.ts";
import { Check, Cross, Face } from "../face.tsx";
import { money, type Model, type PairView, type Snapshot } from "../view.ts";

const ROLES: Role[] = ["agent", ...TESTING];
const NONE = { input: 0, cached: 0, cache_write: 0, output: 0, usd: 0 };

const Num = ({ children, dim }: { children: React.ReactNode; dim?: boolean }) => (
  <td className="num" data-dim={dim || undefined}>
    {children}
  </td>
);

/** Two bars to the same scale: a number before the token fixes and after them, and how much it moved. */
function Compare({ label, before, after, show }: { label: string; before: number; after: number; show(n: number): string }) {
  const most = Math.max(before, after) || 1;
  return (
    <div className="econ-compare" data-less={after < before || undefined}>
      <span className="econ-compare-label">{label}</span>
      <span className="econ-compare-side">before</span>
      <span className="econ-compare-track">
        <i style={{ width: `${(before / most) * 100}%` }} />
      </span>
      <b>{show(before)}</b>
      <span />
      <span className="econ-compare-side">after</span>
      <span className="econ-compare-track" data-after>
        <i style={{ width: `${(after / most) * 100}%` }} />
      </span>
      <b>{show(after)}</b>
      <strong>{changeOf(before, after)}</strong>
    </div>
  );
}

function Result({ p }: { p: PairView }) {
  if (p.status === "passed") return <Check />;
  if (p.status === "failed") return <Cross />;
  if (p.status === "broken") return <b className="bang">!</b>;
  return <span className="econ-wait">{p.status === "queued" ? "waiting" : "running"}</span>;
}

export function Economics({ snap, model, onPick, onClose }: { snap: Snapshot; model: Model; onPick(p: PairView): void; onClose(): void }) {
  const rounds = snap.rounds.map(roundSpend);
  const all = spendOf(snap.rounds.flatMap((r) => r.pairs));
  const [picked, setPicked] = useState<number>();
  // The tests listed are the latest test round's, unless another is picked: the token-saving check repeats a few of them.
  const shown = rounds.find((r) => r.round.n === picked) ?? rounds.findLast((r) => !r.round.tokenSaving) ?? rounds.at(-1);
  // What a conversation costs now: the latest round whose tests have costs in.
  const latest = rounds.findLast((r) => r.agentPerTest && !r.round.tokenSaving) ?? rounds.findLast((r) => r.agentPerTest);
  const first = rounds.find((r) => r.agentPerTest);
  const other = snap.spent - all.usd;
  const saving = model.run.rounds.filter((r) => r.replay && snap.rounds.some((s) => s.n === r.n && !s.running)).at(-1)?.replay;
  const split = all.counted > 0;
  const effect = fixEffect(snap.rounds);
  const found = model.run.token_findings;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="scrim" onClick={onClose}>
      <aside className="drawer econ" role="dialog" aria-label="Token economics" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <b>Token economics</b>
            <p>What the run has spent, and what one conversation with your agent costs.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Cross />
          </button>
        </header>
        <div className="econ-body">
          <section className="econ-stats">
            <div className="econ-stat">
              <span>Spent so far</span>
              <b>{money(snap.spent)}</b>
              <em>of a {money(model.run.budget.limit_usd)} budget</em>
            </div>
            <div className="econ-stat">
              <span>Your agent</span>
              <b>{split ? dollars(all.byRole.agent.usd) : "–"}</b>
              <em>{split ? `${tokens(sent(all.byRole.agent))} tokens sent, ${percent(cachedShare(all.byRole.agent))} from cache` : "not counted in this run"}</em>
            </div>
            <div className="econ-stat">
              <span>The testing</span>
              <b>{split ? dollars(all.testing.usd) : "–"}</b>
              <em>simulated users, simulated services and the judge</em>
            </div>
            <div className="econ-stat">
              <span>One conversation with your agent</span>
              <b>{latest?.agentPerTest ? dollars(latest.agentPerTest.usd) : "–"}</b>
              <em>
                {latest?.agentPerTest
                  ? `${latest.round.label.toLowerCase()} average${first && first !== latest && first.agentPerTest ? `, ${dollars(first.agentPerTest.usd)} in ${first.round.label.toLowerCase()}` : ""}`
                  : "known once a test finishes"}
              </em>
            </div>
          </section>

          {split && all.usd > 0 && (
            <section className="econ-split" aria-label="Who spent it">
              <div className="econ-bar">
                {ROLES.map((role) => (
                  <i key={role} data-role={role} style={{ flexGrow: all.byRole[role].usd }} title={`${ROLE_LABEL[role]}: ${dollars(all.byRole[role].usd)}`} />
                ))}
              </div>
              <ul>
                {ROLES.map((role) => (
                  <li key={role}>
                    <i data-role={role} />
                    {ROLE_LABEL[role]}
                    <b>{dollars(all.byRole[role].usd)}</b>
                    <span>{percent(all.byRole[role].usd / all.usd)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(effect || found) && (
            <>
              <h4>Token fixes</h4>
              {effect ? (
                <section className="econ-effect">
                  <Compare label="One conversation costs" before={effect.usd.before} after={effect.usd.after} show={dollars} />
                  <Compare label="Tokens sent to the model" before={effect.sent.before} after={effect.sent.after} show={tokens} />
                  <p className="econ-note">
                    The same {effect.tests} tests, {effect.before.label.toLowerCase()} against the {effect.after.label.toLowerCase()}. {percent(effect.cached.after)} of the input now comes from cache
                    (it was {percent(effect.cached.before)}).{" "}
                    {effect.passed.after >= effect.passed.before
                      ? `The agent still passes ${effect.passed.after} of them.`
                      : `The agent passes ${effect.passed.after} of them now, down from ${effect.passed.before}: a token fix changed what it does.`}
                  </p>
                </section>
              ) : (
                <p className="econ-note">Found in round {found!.round}'s real requests. The token round, which measures what fixing them saves, hasn't finished yet.</p>
              )}
              {found && found.findings.length > 0 && (
                <ul className="econ-found">
                  {found.findings.map((f) => (
                    <li key={f.kind}>
                      <div>
                        <b>{f.title}</b>
                        <span>about {tokens(f.tokens_per_conversation)} tokens a conversation</span>
                      </div>
                      {f.evidence.map((e) => (
                        <p key={e}>{e}</p>
                      ))}
                      {!f.safe && <em>Changes what the model sees or can do, so it is fixed only with your yes.</em>}
                    </li>
                  ))}
                </ul>
              )}
              {found && found.findings.length === 0 && <p className="econ-note">Nothing worth fixing was found in round {found.round}'s requests.</p>}
            </>
          )}

          <h4>By round</h4>
          {rounds.length ? (
            <div className="econ-scroll">
              <table className="econ-table">
                <thead>
                  <tr>
                    <th rowSpan={2}>Round</th>
                    <th rowSpan={2} className="num">
                      Tests
                    </th>
                    <th colSpan={5} className="group">
                      Your agent
                    </th>
                    <th colSpan={3} className="group">
                      The testing
                    </th>
                    <th rowSpan={2} className="num">
                      Total
                    </th>
                  </tr>
                  <tr>
                    <th className="num">Tokens sent</th>
                    <th className="num">From cache</th>
                    <th className="num">Tokens back</th>
                    <th className="num">Cost</th>
                    <th className="num">A conversation</th>
                    <th className="num">Users</th>
                    <th className="num">Services</th>
                    <th className="num">Judge</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((r) => {
                    const a = r.byRole.agent;
                    const has = r.counted > 0;
                    return (
                      <tr key={r.round.n} data-active={r === shown || undefined} onClick={() => setPicked(r.round.n)}>
                        <td>{r.round.label}</td>
                        <Num>
                          {r.counted}
                          {r.counted < r.tests && <span className="econ-of"> of {r.tests}</span>}
                        </Num>
                        <Num dim={!has}>{has ? tokens(sent(a)) : "–"}</Num>
                        <Num dim={!has}>{has ? percent(cachedShare(a)) : "–"}</Num>
                        <Num dim={!has}>{has ? tokens(a.output) : "–"}</Num>
                        <Num dim={!has}>{has ? dollars(a.usd) : "–"}</Num>
                        <Num dim={!has}>{r.agentPerTest ? dollars(r.agentPerTest.usd) : "–"}</Num>
                        <Num dim={!has}>{has ? dollars(r.byRole.simulated_user.usd) : "–"}</Num>
                        <Num dim={!has}>{has ? dollars(r.byRole.fake_service.usd) : "–"}</Num>
                        <Num dim={!has}>{has ? dollars(r.byRole.judge.usd) : "–"}</Num>
                        <Num>{dollars(r.usd)}</Num>
                      </tr>
                    );
                  })}
                </tbody>
                {rounds.length > 1 && (
                  <tfoot>
                    <tr>
                      <td>All rounds</td>
                      <Num>{all.counted}</Num>
                      <Num dim={!split}>{split ? tokens(sent(all.byRole.agent)) : "–"}</Num>
                      <Num dim={!split}>{split ? percent(cachedShare(all.byRole.agent)) : "–"}</Num>
                      <Num dim={!split}>{split ? tokens(all.byRole.agent.output) : "–"}</Num>
                      <Num dim={!split}>{split ? dollars(all.byRole.agent.usd) : "–"}</Num>
                      <Num dim={!split}>{split ? dollars(all.byRole.agent.usd / all.counted) : "–"}</Num>
                      <Num dim={!split}>{split ? dollars(all.byRole.simulated_user.usd) : "–"}</Num>
                      <Num dim={!split}>{split ? dollars(all.byRole.fake_service.usd) : "–"}</Num>
                      <Num dim={!split}>{split ? dollars(all.byRole.judge.usd) : "–"}</Num>
                      <Num>{dollars(all.usd)}</Num>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          ) : (
            <p className="econ-empty">Nothing has been spent on tests yet. The first round's costs show up here test by test.</p>
          )}
          {other > 0.005 && rounds.length > 0 && <p className="econ-note">Plus {dollars(other)} outside the tests: trying the agent out before round 1, and any measuring between rounds.</p>}
          {!split && rounds.length > 0 && <p className="econ-note">This run kept each test's total but not who spent it, so the split is empty.</p>}

          {shown && (
            <>
              <div className="econ-h">
                <h4>By test</h4>
                {rounds.length > 1 && (
                  <div className="seg" role="tablist" aria-label="Round">
                    {rounds.map((r) => (
                      <button key={r.round.n} type="button" role="tab" aria-selected={r === shown} onClick={() => setPicked(r.round.n)}>
                        {r.round.tokenSaving ? r.round.label : `Round ${r.round.n}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="econ-scroll">
                <table className="econ-table tests">
                  <thead>
                    <tr>
                      <th rowSpan={2}>Simulated user</th>
                      <th rowSpan={2}>Task</th>
                      <th rowSpan={2} />
                      <th colSpan={4} className="group">
                        Your agent
                      </th>
                      <th rowSpan={2} className="num">
                        The testing
                      </th>
                      <th rowSpan={2} className="num">
                        Total
                      </th>
                    </tr>
                    <tr>
                      <th className="num">Tokens sent</th>
                      <th className="num">From cache</th>
                      <th className="num">Tokens back</th>
                      <th className="num">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.round.pairs.map(testSpend).map(({ view, agent, testing, usd }) => (
                      <tr key={view.key} onClick={() => onPick(view)} title="Open this conversation">
                        <td>
                          <span className="econ-who">
                            <Face person={view.person} size={18} />
                            {view.person.name}
                          </span>
                        </td>
                        <td className="econ-task">
                          {view.pair.kind === "fresh" && <i className="tile-tag">shuffled</i>}
                          {view.title}
                        </td>
                        <td className="econ-result" data-status={view.status}>
                          <Result p={view} />
                        </td>
                        <Num dim={!agent}>{agent ? tokens(sent(agent)) : "–"}</Num>
                        <Num dim={!agent}>{agent ? percent(cachedShare(agent)) : "–"}</Num>
                        <Num dim={!agent}>{agent ? tokens(agent.output) : "–"}</Num>
                        <Num dim={!agent}>{agent ? dollars(agent.usd) : "–"}</Num>
                        <Num dim={!testing}>{testing ? dollars(testing.usd) : "–"}</Num>
                        <Num dim={usd === undefined}>{usd === undefined ? "–" : dollars(usd)}</Num>
                      </tr>
                    ))}
                  </tbody>
                  {shown.counted > 0 && (
                    <tfoot>
                      <tr>
                        <td colSpan={3}>{shown.round.label}</td>
                        <Num>{tokens(sent(shown.byRole.agent))}</Num>
                        <Num>{percent(cachedShare(shown.byRole.agent))}</Num>
                        <Num>{tokens(shown.byRole.agent.output)}</Num>
                        <Num>{dollars(shown.byRole.agent.usd)}</Num>
                        <Num>{dollars(TESTING.reduce((sum, role) => add(sum, shown.byRole[role]), NONE).usd)}</Num>
                        <Num>{dollars(shown.usd)}</Num>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </>
          )}

          {saving && saving.input_tokens.off > 0 && (
            <>
              <h4>Runta's token saving</h4>
              <p className="econ-saving">
                The agent's last {saving.calls} requests were sent again with Runta's token saving on. They carried <b>{tokens(saving.input_tokens.on)}</b> input tokens instead of{" "}
                <b>{tokens(saving.input_tokens.off)}</b>: <b>{percent(1 - saving.input_tokens.on / saving.input_tokens.off)} fewer</b>, worth {dollars(saving.input_usd.off - saving.input_usd.on)} at
                the model's input price.
              </p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
