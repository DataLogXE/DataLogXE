-- Value mapping tables: an entry shows the raw values from fromvalue to tovalue (both included, equal for a single
-- value) as its display text in its color. The archive keeps the raw values.
CREATE TABLE valuemap (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL
);

CREATE UNIQUE INDEX valuemap_name_uq ON valuemap (lower(name));

CREATE TABLE valuemapentry (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    valuemapid integer NOT NULL REFERENCES valuemap(id) ON DELETE CASCADE,
    sort integer NOT NULL,
    fromvalue double precision NOT NULL,
    tovalue double precision NOT NULL,
    display text NOT NULL,
    color text NOT NULL,
    CHECK (fromvalue <= tovalue)
);

CREATE INDEX ix_valuemapentry_map ON valuemapentry (valuemapid, sort);

-- The mapping table of a data tag, null shows the raw value
ALTER TABLE datatag ADD COLUMN valuemapid integer REFERENCES valuemap(id);

CREATE INDEX ix_datatag_valuemap ON datatag (valuemapid) WHERE valuemapid IS NOT NULL;

UPDATE parameter SET value = '19' WHERE key = 'VERSION';
