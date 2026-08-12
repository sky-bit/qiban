CREATE TABLE `cost_advices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`createdByUserId` int NOT NULL,
	`period` varchar(7) NOT NULL,
	`category` varchar(100) NOT NULL,
	`suggestedAmount` decimal(15,2) NOT NULL,
	`reason` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cost_advices_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tax_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`period` varchar(7) NOT NULL,
	`taxType` varchar(50) NOT NULL,
	`income` decimal(15,2),
	`cost` decimal(15,2),
	`profit` decimal(15,2),
	`taxPayable` decimal(15,2),
	`taxPaid` decimal(15,2),
	`remark` text,
	`status` enum('draft','submitted','accepted','rejected') NOT NULL DEFAULT 'submitted',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tax_records_id` PRIMARY KEY(`id`),
	CONSTRAINT `tax_records_company_period_type_uq` UNIQUE(`companyId`,`period`,`taxType`)
);
--> statement-breakpoint
ALTER TABLE `cost_advices` ADD CONSTRAINT `cost_advices_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cost_advices` ADD CONSTRAINT `cost_advices_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tax_records` ADD CONSTRAINT `tax_records_companyId_companies_id_fk` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `cost_advices_company_period_idx` ON `cost_advices` (`companyId`,`period`);--> statement-breakpoint
CREATE INDEX `tax_records_company_period_idx` ON `tax_records` (`companyId`,`period`);