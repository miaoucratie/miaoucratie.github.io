ALTER TABLE reservation_requests ADD COLUMN service TEXT NOT NULL DEFAULT 'garde';
ALTER TABLE reservation_requests ADD COLUMN deja_client INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reservation_requests ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reservation_requests ADD COLUMN solidaire INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reservation_requests ADD COLUMN details TEXT NOT NULL DEFAULT '';
