import pg from 'pg';

// date → 'YYYY-MM-DD' (no timezone shifts), numeric and bigint → number.
// Money columns are numeric(12,2), well inside the safe range of a JS number.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export { pg };
