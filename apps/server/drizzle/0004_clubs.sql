CREATE TABLE play_groups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title varchar(48) NOT NULL,
 code varchar(16) NOT NULL UNIQUE,
 owner uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE play_members (
 group_id uuid NOT NULL REFERENCES play_groups(id) ON DELETE CASCADE,
 player uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(group_id,player)
);
--> statement-breakpoint
CREATE INDEX play_members_idx ON play_members(player);
--> statement-breakpoint
CREATE TABLE lesson_progress (
 player uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 game varchar(20) NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 correct integer NOT NULL DEFAULT 0,
 PRIMARY KEY(player,game)
);
