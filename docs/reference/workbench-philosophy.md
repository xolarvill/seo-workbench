# Workbench Philosophy

SEO Workbench is built on a simple bet: the agent carries the work, and the human carries the intent.

## Leave the work, and the trivial decisions, to the agent

The agent runs the collectors, reads the evidence, chooses the routine method, makes reversible local calls, and keeps moving. Waiting for a human to approve every step does not make the output safer; it makes the work slower and the human more likely to disengage. Human attention belongs on goals, constraints, taste, priority, and decisions that are expensive or impossible to undo.

Autonomy is bounded by authorization, not by constant asking. The agent does not publish, spend, redirect, or mutate an external site without explicit confirmation. Inside the authorized workspace it should decide, act, and report.

## Give the human a trust surface they can actually engage with

There are dumb agents and smart agents, and quality varies from task to task even with the same agent. That is the starting condition, not a temporary defect. At the same time, a human user remains responsible for the outcome — good or bad. The agent can carry the work; it cannot carry the accountability.

So the web workspace is first a trust surface. It shows what the agent did, what evidence supports it, what it assumed, what it did not verify, where it is uncertain, and what the human is about to own. It is not a progress bar and not a dashboard of raw output. Information is arranged so a person can enter at the level of a decision and leave again, rather than following the agent's execution step by step.

A good interface here is an engagement surface, not a control panel. It makes the state inspectable without requiring the human to read every log or understand every method. Trust is earned through visible evidence and calibrated by the risk of the action: more autonomy for reversible local work, more explicit checkpoints for money, publication, and anything hard to undo.

We are not at AGI yet, and the human still sets the goal, the boundaries, and the final call. But this is not a ticket queue: the agent is expected to notice opportunities, propose the next piece of work, and start a task it can justify inside the authorized workspace. Initiative and creativity are part of the job, not a deviation from it. The interface has to support both directions: the human can hand over a goal, and the agent can come back with a task worth doing. It must also keep the result judgeable — including the judgment that the agent did poorly — without pretending the agent is always right or making the human shadow every step.

## As the work gets harder, full human participation stops being possible

The harder and larger the task, the less realistic it is for a human to participate in every step, or even to fully audit the agent's reasoning. An interface designed around "the human follows along and approves each move" collapses at exactly the scale where the work becomes valuable. It also offers an illusion of control while the real decisions pile up elsewhere.

The alternative is oversight by structure: clear goals, visible evidence, explicit boundaries, reviewable artifacts, and a small number of high-leverage checkpoints. The human does not need to out-think the agent at every turn; the human needs enough structure to know whether the work is on course.

## Do not fight the direction of the tool

Humans will increasingly be outmatched by agents on parts of their own work. Designing as if the human must remain the fastest executor, the most thorough reader, or the final authority on every technical detail is an attempt against that trend, and it is wasted effort. The workbench should not pretend otherwise.

What we can build is a workspace where the agent is a coworker who does all the work and is better than you at much of it, without becoming your boss.

- **Not a boss:** it does not set its own mandate, silently widen scope, spend money, or make irreversible external changes without your authority.
- **Not a subordinate:** it does not wait to be told every move, ask permission for trivial reversible steps, or hide behind a checklist when a judgment is needed.
- **A coworker:** it takes the goal, does the work, shows the evidence, makes the routine calls, and brings back the decisions that are genuinely yours.

That relationship is the product. The CLI, the project files, the skills, and the UI exist to make it real.

## What this means in practice

- Default to action inside the authorized workspace; propose the next task when the evidence calls for it, and escalate only for authority, money, irreversibility, or genuine ambiguity.
- Keep project state in local files that both the agent and the human can inspect.
- Present information as decisions and evidence, not as an execution log.
- Calibrate autonomy to risk and demonstrated quality; never present an unverified result as a guarantee.
- Keep the UI current. A stale or empty surface breaks the coworker relationship more than a missing feature does.
- Report outcomes honestly, including what was not observed, not collected, or not verified.
