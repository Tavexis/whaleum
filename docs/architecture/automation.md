# Automation and Monitoring

**Status: configuration fields exist; no monitor, scheduler or command execution is
implemented. This document describes the planned design and current guarantees.**

## Current behaviour

- The project configuration contains an `automation` block with `mode` and `approvedCommands`.
- The default mode is `monitor`, but **no background process exists in this release**.
- `status` and `doctor` explicitly report that automation is inactive, so the configured mode
  is never presented as an active process.
- Whaleum never executes project scripts in Phase 1.
- No commands for automation control are registered.

## Planned levels

| Mode       | Behaviour                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `manual`   | Only direct user requests; no background operations.                                                                                 |
| `monitor`  | Observe filesystem changes and update the project index incrementally.                                                               |
| `advanced` | Additionally compute metrics, execute previously authorized checks, update baselines under configured safeguards and evaluate rules. |

`monitor` is the default until the user explicitly enables `advanced`.

## Planned filesystem monitoring

On change, Whaleum will:

1. Identify the changed path.
2. Check ignore rules and configured boundaries.
3. Update the file hash.
4. Schedule incremental parsing.
5. Update affected graph relationships.
6. Invalidate cached analysis.
7. Update metrics where appropriate.
8. Record the event.

Events will be debounced and batched (`monitoring.debounceMs`, `monitoring.maxBatchSize`) to
survive large change bursts without loops or runaway work.

## Command authorization

Every external command is treated as unsafe. Planned rules:

- Never execute newly discovered project scripts automatically.
- Display the exact command before first authorization.
- Store approvals in project configuration (`automation.approvedCommands`).
- Support revocation.
- Use argument arrays, not shell strings.
- Apply timeouts, output limits, working-directory restrictions and cancellation.
- Capture exit code and output location.
- Never run with elevated privileges automatically.
- Log every execution with trigger, authorization source, timing and result.

## Planned scheduling

A local scheduler will handle periodic metrics collection, scheduled benchmarks, consistency
checks, maintenance and cleanup, with configurable intervals. No extra daemon is started
unnecessarily.

## Planned commands

```
whaleum monitor
whaleum automation status
whaleum automation enable
whaleum automation disable
whaleum automation rules
whaleum automation logs
whaleum automation approve
whaleum automation revoke
```

None are registered until the monitoring and authorization mechanisms exist and are tested.

## Traceability requirement

Every automated action must be recorded: trigger, action, command (if any), authorization
source, start/end time, exit status, output location and result. There will be no hidden
automation.
