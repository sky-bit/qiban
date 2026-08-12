CREATE TABLE `agencies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerUserId` int NOT NULL,
	`name` varchar(200) NOT NULL,
	`contactName` varchar(50),
	`contactPhone` varchar(30),
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `agencies_id` PRIMARY KEY(`id`),
	CONSTRAINT `agencies_owner_user_uq` UNIQUE(`ownerUserId`)
);
--> statement-breakpoint
CREATE TABLE `declaration_analyses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`declarationFileId` int NOT NULL,
	`extractedData` text,
	`summary` text,
	`confidence` decimal(4,3),
	`status` enum('completed','manual_required','failed') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `declaration_analyses_id` PRIMARY KEY(`id`),
	CONSTRAINT `declaration_analyses_declaration_uq` UNIQUE(`declarationFileId`)
);
--> statement-breakpoint
CREATE TABLE `declaration_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`fileId` varchar(36) NOT NULL,
	`uploadedByUserId` int NOT NULL,
	`period` varchar(7) NOT NULL,
	`documentType` enum('vat_return','income_tax_return','financial_statement','other') NOT NULL DEFAULT 'other',
	`status` enum('uploaded','analyzing','analyzed','failed') NOT NULL DEFAULT 'uploaded',
	`failureReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `declaration_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `declaration_files_file_uq` UNIQUE(`fileId`)
);
--> statement-breakpoint
CREATE TABLE `financial_advices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`declarationFileId` int,
	`title` varchar(200) NOT NULL,
	`content` text NOT NULL,
	`priority` enum('high','medium','low') NOT NULL DEFAULT 'medium',
	`status` enum('draft','published') NOT NULL DEFAULT 'draft',
	`reviewedByUserId` int,
	`publishedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `financial_advices_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `uploaded_files` MODIFY COLUMN `category` enum('business_license','tax_declaration') NOT NULL DEFAULT 'business_license';--> statement-breakpoint
ALTER TABLE `companies` ADD `agencyId` int;--> statement-breakpoint
ALTER TABLE `agencies` ADD CONSTRAINT `agencies_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `declaration_analyses` ADD CONSTRAINT `declaration_analyses_declarationFileId_declaration_files_id_fk` FOREIGN KEY (`declarationFileId`) REFERENCES `declaration_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `declaration_files` ADD CONSTRAINT `declaration_files_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `declaration_files` ADD CONSTRAINT `declaration_files_fileId_uploaded_files_id_fk` FOREIGN KEY (`fileId`) REFERENCES `uploaded_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `declaration_files` ADD CONSTRAINT `declaration_files_uploadedByUserId_users_id_fk` FOREIGN KEY (`uploadedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `financial_advices` ADD CONSTRAINT `financial_advices_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `financial_advices` ADD CONSTRAINT `financial_advices_declarationFileId_declaration_files_id_fk` FOREIGN KEY (`declarationFileId`) REFERENCES `declaration_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `financial_advices` ADD CONSTRAINT `financial_advices_reviewedByUserId_users_id_fk` FOREIGN KEY (`reviewedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `declaration_files_company_period_idx` ON `declaration_files` (`companyId`,`period`);--> statement-breakpoint
CREATE INDEX `financial_advices_company_status_idx` ON `financial_advices` (`companyId`,`status`);--> statement-breakpoint
CREATE INDEX `financial_advices_declaration_idx` ON `financial_advices` (`declarationFileId`);--> statement-breakpoint
ALTER TABLE `companies` ADD CONSTRAINT `companies_agencyId_agencies_id_fk` FOREIGN KEY (`agencyId`) REFERENCES `agencies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `companies_agency_status_idx` ON `companies` (`agencyId`,`status`);