SELECT
    visit.visit_id AS visit_id,
    visit.voided AS visit_voided,
    location.name AS location,
    visit.date_started AS date_started,
    visit.date_stopped AS date_stopped,
    visit_type.name AS type,
    (
        SELECT LISTAGG(
            CONCAT_WS(
                ': ',
                a.attribute_type_name,
                a.attribute_value
            ), ' / '
        )
        FROM (
            SELECT DISTINCT
                va.visit_id,
                vat.name AS attribute_type_name,
                CASE
                    WHEN vat.datatype = 'org.openmrs.customdatatype.datatype.ConceptDatatype' THEN cn.name
                    ELSE va.value_reference
                END AS attribute_value
            FROM
                visit_attribute va
                LEFT JOIN visit_attribute_type vat ON va.attribute_type_id = vat.visit_attribute_type_id
                LEFT JOIN concept c ON va.value_reference = c.uuid
                LEFT JOIN concept_name cn ON c.concept_id = cn.concept_id AND cn.locale_preferred = true AND cn.locale = 'en' AND cn.voided = false
            WHERE
                va.visit_id = visit.visit_id
        ) AS a WHERE a.attribute_value IS NOT NULL
    ) AS visit_attributes,
    person.gender AS patient_gender,
    person.birthdate AS patient_birthdate,
    person.birthdate_estimated AS patient_birthdate_estimated,
    timestampdiff(year, person.birthdate, visit.date_started) AS patient_age_at_visit,
    person.dead AS patient_dead,
    person.death_date AS patient_death_date,
    person.cause_of_death AS patient_cause_of_death,
    visit.uuid AS visit_uuid,
    visit_type.uuid AS visit_type_uuid,
    location.uuid AS location_uuid,
    person.uuid AS patient_uuid,
    creator.person_uuid AS creator_uuid
FROM
    visit
    LEFT JOIN visit_type visit_type ON visit.visit_type_id = visit_type.visit_type_id
    LEFT JOIN person person ON visit.patient_id = person.person_id
    -- UVL-EMR#1037: visit.creator is a users.user_id, not a person_id: resolve it through users to the creator's
    -- person uuid. Each side is first reduced to one row per id. LAST_VALUE, not MAX: the planner drops a MAX
    -- grouped on a primary key, and then an edit to a user or person row rewrites every row it created.
    -- With the aggregate kept, an edit that leaves person_id and uuid unchanged emits nothing.
    LEFT JOIN (
        SELECT creator_user.user_id AS user_id, creator_person.person_uuid AS person_uuid
        FROM (SELECT user_id, LAST_VALUE(person_id) AS person_id FROM users GROUP BY user_id) creator_user
        JOIN (SELECT person_id, LAST_VALUE(CAST(uuid AS STRING)) AS person_uuid FROM person GROUP BY person_id) creator_person
            ON creator_person.person_id = creator_user.person_id
    ) creator ON visit.creator = creator.user_id
    LEFT JOIN location location ON visit.location_id = location.location_id
GROUP BY
    visit.visit_id,
    visit.voided,
    location.name,
    visit.date_started,
    visit.date_stopped,
    visit_type.name,
    person.gender,
    person.birthdate,
    person.birthdate_estimated,
    person.dead,
    person.death_date,
    person.cause_of_death,
    visit.uuid,
    visit_type.uuid,
    location.uuid,
    person.uuid,
    creator.person_uuid