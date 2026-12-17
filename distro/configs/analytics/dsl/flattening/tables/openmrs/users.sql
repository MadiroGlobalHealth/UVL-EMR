CREATE TABLE `users` (
  `user_id` int,
  `person_id` int,
  `retired` BOOLEAN,
  `uuid` VARCHAR,
  PRIMARY KEY (`user_id`) NOT ENFORCED
)
