# Suggested alerts

| Alert         | Expression (PromQL)                                                                                                             | Why                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| High 5xx rate | `sum(rate(http_request_duration_seconds_count{status=~"5.."}[5m])) / sum(rate(http_request_duration_seconds_count[5m])) > 0.02` | Unhandled errors     |
| Slow API      | `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))) > 1`                                    | p95 latency over 1 s |
| Login attack  | `rate(auth_failed_logins_total[5m]) > 5`                                                                                        | Credential stuffing  |
| API down      | `up{job="zylvexa-api"} == 0`                                                                                                    | Availability         |

Queue health (waiting/failed jobs, dead-letter size) and stuck outbox events
(`SELECT count(*) FROM outbox_events WHERE status='PENDING' AND created_at < now() - interval '5 minutes'`)
should be added as the next exporter step; see docs/runbooks/queue-failure.md.
