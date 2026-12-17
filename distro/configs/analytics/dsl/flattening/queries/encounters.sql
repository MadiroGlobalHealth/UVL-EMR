select
    encounter.encounter_id AS encounter_id,
    encounter.voided AS encounter_voided,
    location.name AS location,
    encounter.encounter_datetime AS encounter_datetime,
    encounter_type.name AS encounter_type,
    visit_type.name AS visit_type,
    visit.date_started AS visit_date_started,
    visit.date_stopped AS visit_date_stopped,
    form.name AS form_name,
    form.uuid AS form_uuid,
    form.version AS form_version,
    encounter.uuid AS encounter_uuid,
    encounter_type.uuid AS encounter_type_uuid,
    visit.uuid AS visit_uuid,
    person.uuid AS patient_uuid,
    location.uuid AS location_uuid,
    creator.person_uuid AS creator_uuid
from
    encounter
    LEFT JOIN encounter_type encounter_type ON encounter.encounter_type = encounter_type.encounter_type_id
    LEFT JOIN location location ON encounter.location_id = location.location_id
    LEFT JOIN form form ON encounter.form_id = form.form_id
    LEFT JOIN visit visit ON encounter.visit_id = visit.visit_id
    LEFT JOIN person person ON encounter.patient_id = person.person_id
    LEFT JOIN visit_type visit_type ON visit.visit_type_id = visit_type.visit_type_id
    -- UVL-EMR#1037: encounter.creator is a users.user_id, not a person_id: resolve it through users to the creator's
    -- person uuid. Each side is first reduced to one row per id. LAST_VALUE, not MAX: the planner drops a MAX
    -- grouped on a primary key, and then an edit to a user or person row rewrites every row it created.
    -- With the aggregate kept, an edit that leaves person_id and uuid unchanged emits nothing.
    LEFT JOIN (
        SELECT creator_user.user_id AS user_id, creator_person.person_uuid AS person_uuid
        FROM (SELECT user_id, LAST_VALUE(person_id) AS person_id FROM users GROUP BY user_id) creator_user
        JOIN (SELECT person_id, LAST_VALUE(CAST(uuid AS STRING)) AS person_uuid FROM person GROUP BY person_id) creator_person
            ON creator_person.person_id = creator_user.person_id
    ) creator ON encounter.creator = creator.user_id