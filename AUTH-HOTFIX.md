# Mini App authentication hotfix

The serverless platform verifies initData before executing an endpoint. Alpha used Number.isSafeInteger on user.id and auth_date before any normalization and collapsed all rejections into Unauthorized. Canonical decimal-string values were therefore rejected even when the platform had verified the context. The patch normalizes strictly, preserves the 24-hour age limit and 60-second future tolerance, and never accepts identity from request input. Registration receives the normalized actor ID. The actual field types in an authentic Telegram client are not yet observed; do not claim root cause until the live diagnostic confirms the legacy decision.

The workspace bootstrap records a rolling, one-hour sample of only type names and status enums. No user ID, raw auth timestamp, signature, name, or initData is recorded. Remove temporary diagnostics after acceptance. Platform-side 401s occur before endpoint invocation and will not produce a sample.
