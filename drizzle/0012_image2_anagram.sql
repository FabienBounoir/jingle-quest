ALTER TABLE "questions" DROP CONSTRAINT "questions_type";--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "image2" "bytea";--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "image2_mime" text;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_type" CHECK ("questions"."type" in ('list', 'choice', 'number', 'order', 'zone', 'match', 'blur', 'zoom', 'pin', 'word', 'anagram'));