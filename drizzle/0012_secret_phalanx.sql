CREATE TABLE "youtube_search" (
	"title" text PRIMARY KEY NOT NULL,
	"videos" jsonb NOT NULL,
	"searched_at" timestamp with time zone NOT NULL
);
