# Arena releases

Production follows main in My Workspace. Preview follows staging in Arena Preview using preview.yaml. Keep the production Blueprint on render.yaml. Never copy live credentials or live database snapshots into preview.

1. Branch from staging. Test changes with npm ci, node refresh-headers.cjs and npm test. Include any updated vercel.json in the commit.
2. Push to staging. Review the automated checks and the preview. Use test data only. The preview starts a private temporary MongoDB replica set on loopback. It resets on restart, including after the free service sleeps.
3. Sign in as preview@example.org using the preview service's ARENA_PREVIEW_PASSWORD from Render Environment. Change the temporary password at first sign-in for each new instance.
4. Open a pull request from staging to main. Review data changes, make a backup before schema migrations and wait for green checks. Merge only after approval. Never push directly to main.
5. Check the production health endpoint, login and standings after release. For rollback, use the last good Render deploy and revert the merge through a pull request. A code rollback cannot reverse database changes.
