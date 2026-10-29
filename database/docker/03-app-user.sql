-- Docker only: runs once after schema.sql and seed.sql, the first time the container starts.
-- Docker creates the vse_app user (password = DB_PASSWORD in server/.env) with full rights on
-- vse_sport_centre. The website only needs to read and change data, so cut it back to that.
--
-- The official image grants on the escaped pattern `vse\_sport\_centre`, so revoke everything the
-- user has (whatever form it was granted in), then grant exactly what the API needs.

REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'vse_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON vse_sport_centre.* TO 'vse_app'@'%';
FLUSH PRIVILEGES;
