# Tasks

## 1. Installation

- [x] 1.1 Reject installation without agents before any write, and verify the project is left unchanged.
- [x] 1.2 Report installations without agents in doctor, and verify `update --tools` repairs them.
- [x] 1.3 Verify detection of existing agent directories still works.
- [x] 1.4 Support `--tools none`, and verify it persists across updates and is rejected alongside other tools or installed skills.
- [x] 1.5 Report missing agents alongside other doctor findings, and verify they appear in the same run.

## 2. Integration

- [x] 2.1 Extend the packaged CLI smoke test with a project that has no agents.
- [x] 2.2 Update the README and changelog.
- [x] 2.3 Run all tests, type-checking, OpenRoad doctor, and strict OpenSpec validation successfully.
