-- 创建敏感配置查看审计表
-- 与 0007_backup_audit_logs 风格一致，使用 IF NOT EXISTS 保证幂等
CREATE TABLE IF NOT EXISTS "secret_reveal_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_email" text NOT NULL,
	"field_key" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "secret_reveal_user_email_idx" ON "secret_reveal_logs" USING btree ("user_email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "secret_reveal_field_key_idx" ON "secret_reveal_logs" USING btree ("field_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "secret_reveal_created_at_idx" ON "secret_reveal_logs" USING btree ("created_at");
