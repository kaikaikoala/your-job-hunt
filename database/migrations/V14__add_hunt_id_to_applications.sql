ALTER TABLE applications ADD COLUMN hunt_id UUID;

UPDATE applications a
SET hunt_id = h.hunt_id
FROM hunts h
WHERE h.user_id = a.user_id;

CREATE INDEX idx_applications_hunt_id ON applications (hunt_id);

ALTER TABLE applications
    ADD CONSTRAINT fk_applications_hunt
    FOREIGN KEY (hunt_id, user_id) REFERENCES hunts (hunt_id, user_id)
    ON DELETE RESTRICT;
