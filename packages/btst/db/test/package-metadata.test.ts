import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface PackageManifest {
	name?: string;
	version?: string;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
}

const btstCohortPackageDirectories = [
	"adapter-drizzle",
	"adapter-kysely",
	"adapter-memory",
	"adapter-mongodb",
	"adapter-prisma",
	"db",
	"plugins",
] as const;

const betterAuthConsumers = [
	"adapter-drizzle",
	"adapter-kysely",
	"adapter-memory",
	"adapter-mongodb",
	"adapter-prisma",
	"cli",
] as const;

async function readManifest(directory: string): Promise<PackageManifest> {
	const path = resolve(process.cwd(), "..", directory, "package.json");
	return JSON.parse(await readFile(path, "utf8"));
}

describe("BTST package dependency alignment", () => {
	/**
	 * @see https://github.com/better-stack-ai/better-stack/issues/163
	 */
	it("keeps the database cohort on one patch version", async () => {
		const manifests = await Promise.all(
			btstCohortPackageDirectories.map(readManifest),
		);

		for (const manifest of manifests) {
			expect(manifest.version, manifest.name).toBe("3.0.2-beta.0");
		}
	});

	it("includes the CLI in this coordinated major release", async () => {
		const manifest = await readManifest("cli");

		expect(manifest.version).toBe("3.0.2-beta.0");
	});

	/**
	 * @see https://github.com/better-stack-ai/better-stack/issues/163
	 */
	it("shares the exact Better Auth type universe with consumers", async () => {
		const dbManifest = await readManifest("db");

		expect(dbManifest.dependencies ?? {}).not.toHaveProperty("better-auth");
		expect(dbManifest.dependencies ?? {}).not.toHaveProperty(
			"@better-auth/core",
		);
		expect(dbManifest.dependencies ?? {}).not.toHaveProperty(
			"@better-auth/utils",
		);
		expect(dbManifest.peerDependencies).toMatchObject({
			"@better-auth/core": "1.7.30",
			"@better-auth/utils": "0.5.2",
			"better-auth": "1.7.30",
		});
		expect(dbManifest.devDependencies).toMatchObject({
			"@better-auth/core": "workspace:*",
			"@better-auth/utils": "catalog:",
			"better-auth": "workspace:*",
		});
		for (const packageDirectory of ["better-auth", "core"]) {
			const manifest = JSON.parse(
				await readFile(
					resolve(process.cwd(), "../..", packageDirectory, "package.json"),
					"utf8",
				),
			) as PackageManifest;
			expect(manifest.version).toBe("1.7.30");
		}

		for (const directory of betterAuthConsumers) {
			const manifest = await readManifest(directory);
			expect(manifest.peerDependencies, manifest.name).toMatchObject({
				"@better-auth/core": "1.7.30",
				"@better-auth/utils": "0.5.2",
				"better-auth": "1.7.30",
			});
		}
	});
});
