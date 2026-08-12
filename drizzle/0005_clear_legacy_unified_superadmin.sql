-- Dedicated backoffice identities are the only identities allowed to retain
-- elevated backoffice roles. Unified-login records left elevated by the legacy
-- OWNER_OPEN_ID path are safely returned to the customer role.
UPDATE `users` AS `user`
LEFT JOIN `backoffice_accounts` AS `account` ON `account`.`userId` = `user`.`id`
SET `user`.`role` = 'client'
WHERE `user`.`role` IN ('super_admin', 'agency_operator', 'admin')
  AND `account`.`userId` IS NULL;
