import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	BTST_CLI_PACKAGE_DIRECTORY,
	createBtstCliReleasePlan,
	formatBtstCliReleasePlan,
} from "../../../../scripts/btst-cli-release-plan";

describe("createBtstCliReleasePlan", () => {
	it.each([
		["3.0.1", "latest"],
		["3.0.2-beta.0", "beta"],
	])("selects only @btst/cli for version %s", (version, npmTag) => {
		expect(
			createBtstCliReleasePlan(`btst-cli-v${version}`, {
				name: "@btst/cli",
				version,
			}),
		).toEqual({
			packageDirectory: BTST_CLI_PACKAGE_DIRECTORY,
			packageName: "@btst/cli",
			version,
			npmTag,
		});
	});

	it("formats only valid GitHub step outputs", () => {
		expect(
			formatBtstCliReleasePlan(
				createBtstCliReleasePlan("btst-cli-v3.0.1", {
					name: "@btst/cli",
					version: "3.0.1",
				}),
			),
		).toBe(
			[
				"package_directory=packages/btst/cli",
				"package_name=@btst/cli",
				"version=3.0.1",
				"npm_tag=latest",
				"",
			].join("\n"),
		);
	});

	it("writes entrypoint output directly to the GitHub output file", () => {
		const repositoryRoot = fileURLToPath(
			new URL("../../../../", import.meta.url),
		);
		const temporaryDirectory = mkdtempSync(
			join(tmpdir(), "btst-cli-release-plan-"),
		);
		const { version }: { version: string } = JSON.parse(
			readFileSync(new URL("../package.json", import.meta.url), "utf8"),
		);
		const githubOutput = join(temporaryDirectory, "github-output");

		try {
			const stdout = execFileSync(
				"pnpm",
				[
					"--filter",
					"@btst/cli",
					"exec",
					"tsx",
					"../../../scripts/btst-cli-release-plan.ts",
					`btst-cli-v${version}`,
				],
				{
					cwd: repositoryRoot,
					encoding: "utf8",
					env: { ...process.env, GITHUB_OUTPUT: githubOutput },
				},
			);

			expect(stdout).not.toContain("package_directory=");
			expect(readFileSync(githubOutput, "utf8")).toBe(
				[
					"package_directory=packages/btst/cli",
					"package_name=@btst/cli",
					`version=${version}`,
					`npm_tag=${version.split("-")[1]?.split(".")[0] ?? "latest"}`,
					"",
				].join("\n"),
			);

			const workflow = readFileSync(
				resolve(repositoryRoot, ".github/workflows/better-db-release.yml"),
				"utf8",
			);
			expect(workflow).toContain(
				'run: pnpm --filter @btst/cli exec tsx ../../../scripts/btst-cli-release-plan.ts "$RELEASE_TAG"',
			);
			expect(workflow).not.toContain(
				'run: pnpm --filter @btst/cli exec tsx ../../../scripts/btst-cli-release-plan.ts "$RELEASE_TAG" >> "$GITHUB_OUTPUT"',
			);
		} finally {
			rmSync(temporaryDirectory, { recursive: true, force: true });
		}
	});

	it.each(["@btst/db", "@btst/adapter-drizzle", "@btst/adapter-prisma"])(
		"rejects publishing %s through the CLI release path",
		(packageName) => {
			expect(() =>
				createBtstCliReleasePlan("btst-cli-v3.0.1", {
					name: packageName,
					version: "3.0.1",
				}),
			).toThrow("Release package must be @btst/cli");
		},
	);

	it("rejects the cohort release tag", () => {
		expect(() =>
			createBtstCliReleasePlan("btst-v3.0.1", {
				name: "@btst/cli",
				version: "3.0.1",
			}),
		).toThrow("CLI release tag must start with btst-cli-v");
	});
});
