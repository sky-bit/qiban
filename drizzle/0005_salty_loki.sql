CREATE TABLE `loan_assessment_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`userId` int NOT NULL,
	`provider` enum('enterprise_credit','personal_credit','jellyfish_report') NOT NULL,
	`eventType` enum('query_opened','file_returned') NOT NULL,
	`consentVersion` varchar(40) NOT NULL,
	`fileId` varchar(36),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `loan_assessment_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `uploaded_files` MODIFY COLUMN `category` enum('business_license','tax_declaration','business_contract','employee_contract','loan_assessment') NOT NULL DEFAULT 'business_license';--> statement-breakpoint
ALTER TABLE `loan_assessment_events` ADD CONSTRAINT `loan_assessment_events_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_assessment_events` ADD CONSTRAINT `loan_assessment_events_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loan_assessment_events` ADD CONSTRAINT `loan_assessment_events_fileId_uploaded_files_id_fk` FOREIGN KEY (`fileId`) REFERENCES `uploaded_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `loan_assessment_events_company_created_idx` ON `loan_assessment_events` (`companyId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `loan_assessment_events_provider_created_idx` ON `loan_assessment_events` (`provider`,`createdAt`);--> statement-breakpoint
CREATE INDEX `loan_assessment_events_file_idx` ON `loan_assessment_events` (`fileId`);