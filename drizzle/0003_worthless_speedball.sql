CREATE TABLE `business_contracts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerUserId` int NOT NULL,
	`fileId` varchar(36) NOT NULL,
	`title` varchar(200) NOT NULL,
	`counterparty` varchar(200),
	`contractType` varchar(100),
	`status` enum('uploaded','analyzing','analyzed','failed') NOT NULL DEFAULT 'uploaded',
	`failureReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `business_contracts_id` PRIMARY KEY(`id`),
	CONSTRAINT `business_contracts_file_uq` UNIQUE(`fileId`)
);
--> statement-breakpoint
CREATE TABLE `contract_analyses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`contractId` int NOT NULL,
	`analysisPayload` text NOT NULL,
	`riskLevel` enum('high','medium','low','unknown') NOT NULL DEFAULT 'unknown',
	`status` enum('completed','manual_required','failed') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `contract_analyses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employee_contract_analyses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employeeContractId` int NOT NULL,
	`analysisPayload` text NOT NULL,
	`status` enum('completed','manual_required','failed') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `employee_contract_analyses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employee_contracts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerUserId` int NOT NULL,
	`employeeId` int NOT NULL,
	`fileId` varchar(36) NOT NULL,
	`status` enum('uploaded','analyzing','analyzed','failed') NOT NULL DEFAULT 'uploaded',
	`failureReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employee_contracts_id` PRIMARY KEY(`id`),
	CONSTRAINT `employee_contracts_file_uq` UNIQUE(`fileId`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerUserId` int NOT NULL,
	`name` varchar(80) NOT NULL,
	`jobTitle` varchar(100) NOT NULL,
	`department` varchar(100),
	`city` varchar(100),
	`experienceYears` int,
	`employmentType` enum('full_time','part_time','contractor','intern','other') NOT NULL DEFAULT 'full_time',
	`joinedOn` date,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `employees_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `local_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `local_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `local_accounts_user_uq` UNIQUE(`userId`),
	CONSTRAINT `local_accounts_email_uq` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `uploaded_files` MODIFY COLUMN `category` enum('business_license','tax_declaration','business_contract','employee_contract') NOT NULL DEFAULT 'business_license';--> statement-breakpoint
ALTER TABLE `business_contracts` ADD CONSTRAINT `business_contracts_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `business_contracts` ADD CONSTRAINT `business_contracts_fileId_uploaded_files_id_fk` FOREIGN KEY (`fileId`) REFERENCES `uploaded_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `contract_analyses` ADD CONSTRAINT `contract_analyses_contractId_business_contracts_id_fk` FOREIGN KEY (`contractId`) REFERENCES `business_contracts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_contract_analyses` ADD CONSTRAINT `emp_contract_analysis_contract_fk` FOREIGN KEY (`employeeContractId`) REFERENCES `employee_contracts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_contracts` ADD CONSTRAINT `employee_contracts_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_contracts` ADD CONSTRAINT `employee_contracts_employeeId_employees_id_fk` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employee_contracts` ADD CONSTRAINT `employee_contracts_fileId_uploaded_files_id_fk` FOREIGN KEY (`fileId`) REFERENCES `uploaded_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `employees` ADD CONSTRAINT `employees_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `local_accounts` ADD CONSTRAINT `local_accounts_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `business_contracts_owner_status_idx` ON `business_contracts` (`ownerUserId`,`status`);--> statement-breakpoint
CREATE INDEX `contract_analyses_contract_created_idx` ON `contract_analyses` (`contractId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `employee_contract_analyses_contract_created_idx` ON `employee_contract_analyses` (`employeeContractId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `employee_contracts_owner_employee_idx` ON `employee_contracts` (`ownerUserId`,`employeeId`);--> statement-breakpoint
CREATE INDEX `employees_owner_name_idx` ON `employees` (`ownerUserId`,`name`);
