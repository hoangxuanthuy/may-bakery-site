-- One order per form submission: the browser sends the same Idempotency-Key when it
-- retries after a lost response, and the Worker answers with the order already stored.
ALTER TABLE preorders ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX preorders_request_id ON preorders (request_id);
