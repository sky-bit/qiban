CREATE TABLE `backoffice_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`username` varchar(80) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`mustChangePassword` boolean NOT NULL DEFAULT true,
	`status` enum('active','suspended') NOT NULL DEFAULT 'active',
	`createdByUserId` int,
	`lastSignedIn` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `backoffice_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `backoffice_accounts_user_uq` UNIQUE(`userId`),
	CONSTRAINT `backoffice_accounts_username_uq` UNIQUE(`username`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('user','admin','client','super_admin','agency_operator') NOT NULL DEFAULT 'client';--> statement-breakpoint
ALTER TABLE `business_contracts` ADD `companyId` int;--> statement-breakpoint
ALTER TABLE `employee_contracts` ADD `companyId` int;--> statement-breakpoint
ALTER TABLE `employees` ADD `companyId` int;--> statement-breakpoint
ALTER TABLE `uploaded_files` ADD `companyId` int;--> statement-breakpoint
UPDATE `users` SET `role` = 'super_admin' WHERE `role` = 'admin';--> statement-breakpoint
UPDATE `users` SET `role` = 'client' WHERE `role` = 'user';--> statement-breakpoint
UPDATE `uploaded_files` AS `file` INNER JOIN `companies` AS `company` ON `company`.`licenseFileId` = `file`.`id` SET `file`.`companyId` = `company`.`id` WHERE `file`.`companyId` IS NULL;--> statement-breakpoint
UPDATE `employees` AS `employee` INNER JOIN (SELECT `ownerUserId`, MIN(`id`) AS `companyId` FROM `companies` WHERE `status` = 'active' GROUP BY `ownerUserId` HAVING COUNT(*) = 1) AS `only_company` ON `only_company`.`ownerUserId` = `employee`.`ownerUserId` SET `employee`.`companyId` = `only_company`.`companyId` WHERE `employee`.`companyId` IS NULL;--> statement-breakpoint
UPDATE `business_contracts` AS `contract` INNER JOIN (SELECT `ownerUserId`, MIN(`id`) AS `companyId` FROM `companies` WHERE `status` = 'active' GROUP BY `ownerUserId` HAVING COUNT(*) = 1) AS `only_company` ON `only_company`.`ownerUserId` = `contract`.`ownerUserId` SET `contract`.`companyId` = `only_company`.`companyId` WHERE `contract`.`companyId` IS NULL;--> statement-breakpoint
UPDATE `employee_contracts` AS `contract` INNER JOIN `employees` AS `employee` ON `employee`.`id` = `contract`.`employeeId` SET `contract`.`companyId` = `employee`.`companyId` WHERE `contract`.`companyId` IS NULL AND `employee`.`companyId` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `backoffice_accounts` ADD CONSTRAINT `backoffice_accounts_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `backoffice_accounts` ADD CONSTRAINT `backoffice_accounts_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `backoffice_accounts_status_idx` ON `backoffice_accounts` (`status`);--> statement-breakpoint
ALTER TABLE `business_contracts` ADD CONSTRAINT `business_contracts_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_contracts` ADD CONSTRAINT `employee_contracts_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `business_contracts_company_status_idx` ON `business_contracts` (`companyId`,`status`);--> statement-breakpoint
CREATE INDEX `employee_contracts_company_employee_idx` ON `employee_contracts` (`companyId`,`employeeId`);--> statement-breakpoint
CREATE INDEX `employees_company_name_idx` ON `employees` (`companyId`,`name`);
