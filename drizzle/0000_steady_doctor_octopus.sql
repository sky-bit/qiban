CREATE TABLE `companies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ownerUserId` int NOT NULL,
	`name` varchar(200) NOT NULL,
	`creditCode` varchar(18) NOT NULL,
	`legalPerson` varchar(50),
	`licenseFileId` varchar(36),
	`status` enum('pending','active','rejected') NOT NULL DEFAULT 'pending',
	`rejectReason` text,
	`healthScore` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `companies_id` PRIMARY KEY(`id`),
	CONSTRAINT `companies_credit_code_uq` UNIQUE(`creditCode`)
);
--> statement-breakpoint
CREATE TABLE `uploaded_files` (
	`id` varchar(36) NOT NULL,
	`ownerUserId` int NOT NULL,
	`category` enum('business_license') NOT NULL DEFAULT 'business_license',
	`storageKey` varchar(255) NOT NULL,
	`originalFileName` varchar(255) NOT NULL,
	`mediaType` varchar(64) NOT NULL,
	`sizeBytes` bigint NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `uploaded_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `uploaded_files_storage_key_uq` UNIQUE(`storageKey`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` text,
	`email` varchar(320),
	`loginMethod` varchar(64),
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`)
);
--> statement-breakpoint
ALTER TABLE `companies` ADD CONSTRAINT `companies_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `companies` ADD CONSTRAINT `companies_licenseFileId_uploaded_files_id_fk` FOREIGN KEY (`licenseFileId`) REFERENCES `uploaded_files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `uploaded_files` ADD CONSTRAINT `uploaded_files_ownerUserId_users_id_fk` FOREIGN KEY (`ownerUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `companies_owner_status_idx` ON `companies` (`ownerUserId`,`status`);--> statement-breakpoint
CREATE INDEX `uploaded_files_owner_idx` ON `uploaded_files` (`ownerUserId`);