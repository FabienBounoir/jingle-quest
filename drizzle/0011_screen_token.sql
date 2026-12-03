ALTER TABLE "users" ADD COLUMN "screen_token" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_screen_token_unique" UNIQUE("screen_token");