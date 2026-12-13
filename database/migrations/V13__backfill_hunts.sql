INSERT INTO hunts (user_id, name, status, start_date)
SELECT a.user_id,
       'My first hunt',
       'active',
       COALESCE(MIN(s.stage_date), MIN(s.created_at)::date, CURRENT_DATE)
FROM applications a
LEFT JOIN application_stage s ON s.app_id = a.app_id
GROUP BY a.user_id;
