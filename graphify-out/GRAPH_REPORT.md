# Graph Report - game (2026-12-20)

## Corpus Check

- 141 files · ~250,930 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 3339 nodes · 9393 edges · 160 communities (130 shown, 30 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 179 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)

- bomb-sites cluster
- finishWeaponHandSwitch cluster
- armor-plate cluster
- Host cluster
- setLampRing cluster
- clearImpacts cluster
- getWorldFirearmModel cluster
- CameraMode cluster
- toListenerSpace cluster
- shatterGlassAt cluster
- addHands cluster
- enemy cluster
- lineup cluster
- raycaster cluster
- impacts cluster
- raycaster cluster
- BOMB_ROUNDS cluster
- CAMERA_MODES cluster
- audio.test cluster
- EnemyUserData cluster
- armor-viewmodel cluster
- .constructor cluster
- enemies cluster
- pickSpawn cluster
- REVIVE_TIME_MS cluster
- .clear cluster
- bomb cluster
- updateGlass cluster
- hideArmorViewmodel cluster
- getAvatarList cluster
- corpses cluster
- player cluster
- client cluster
- GAME_MODE_NAMES cluster
- StageEnvironment cluster
- GlassPane cluster
- bunker cluster
- matchmaking cluster
- getQuality cluster
- third-person-camera cluster
- getSelectedMapKey cluster
- setAvatarDowned cluster
- buildHand cluster
- animations cluster
- AudioPosition cluster
- EnemyUserData cluster
- host-modes.test cluster
- quality cluster
- QualityName cluster
- spatial cluster
- hit-reactions cluster
- currentLoadout cluster
- loadout-panel cluster
- player-card cluster
- ui/hud cluster
- hasTeam cluster
- LineupMember cluster
- glass cluster
- hands cluster
- emitter cluster
- el cluster
- enemies cluster
- .setLoadout cluster
- package.json cluster
- tsconfig.json cluster
- buildEnemyModel cluster
- GameState cluster
- MenuStageMode cluster
- .send cluster
- Client cluster
- conn cluster
- main cluster
- traversal-hands cluster
- session-lifecycle.test cluster
- shooting.test cluster
- lineup-environment cluster
- ref_bun cluster
- Session cluster
- revive-markers cluster
- audio cluster
- maps/definitions cluster
- lineup-slots cluster
- el cluster
- collision cluster
- DOWNTOWN cluster
- shell cluster
- ui/scope cluster
- materials cluster
- LobbyState cluster
- LOW_HEALTH_FRACTION cluster
- session-host.test cluster
- armIK cluster
- loadout-preview cluster
- armor-pickups cluster
- Avatar cluster
- lanUrls cluster
- downed-pose cluster
- recoil cluster
- weapon-icon cluster
- catalog cluster
- killEnemy cluster
- armor-meter cluster
- dialog-picker cluster
- getCorpseDebug cluster
- .oxlintrc.json cluster
- scripts cluster
- ref_node_child_process cluster
- glass.test cluster
- shell.test cluster
- constants cluster
- HoldAction cluster
- fakeLocalStorage cluster
- ui/hud.test cluster
- footsteps cluster
- dependencies cluster
- Runtime-generated textures cluster
- toggleWeaponHand cluster
- Multiplayer networking cluster
- Five arenas cluster
- Web Components UI cluster
- conn cluster
- Private rooms cluster
- Lobby loadouts and spawn inventory cluster
- Strict TypeScript cluster
- Vitest tests for new behavior and bug fixes cluster
- Audio files cluster
- Character models cluster
- Community 129
- Community 130
- Community 131
- Community 132
- Community 133
- Community 134
- Community 135
- Community 136
- Community 137
- Community 138
- Community 139
- Community 140
- Community 141
- Community 142
- Community 143
- Community 144
- Community 145
- Community 146
- Community 147
- Community 148
- Community 149
- Community 150
- Community 151
- Community 152
- Community 153
- Community 154
- Community 155
- Community 159

## God Nodes (most connected - your core abstractions)

1. `vitest` - 145 edges
2. `three` - 122 edges
3. `Host` - 105 edges
4. `TeamId` - 54 edges
5. `game` - 43 edges
6. `Session` - 40 edges
7. `bind()` - 40 edges
8. `camera` - 36 edges
9. `player` - 36 edges
10. `getGroundHeight()` - 34 edges

## Surprising Connections (you probably didn't know these)

- `Entry` --references--> `RoomListing` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts
- `sanitizeListing()` --calls--> `isMapKey()` [EXTRACTED]
  server/lan-server.ts → js/maps/definitions.ts
- `SpectateCandidate` --references--> `TeamId` [EXTRACTED]
  js/systems/spectate.ts → js/net/protocol.ts
- `RoundHudView` --references--> `TeamId` [EXTRACTED]
  js/ui/round-hud.ts → js/net/protocol.ts
- `PlateInfo` --references--> `TeamId` [EXTRACTED]
  js/ui/lobby/lineup-plate.ts → js/net/protocol.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/grenades.ts -> js/systems/shooting.ts -> js/systems/grenades.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/shooting.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/mp-game.ts -> js/systems/input.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/enemy-ai.ts -> js/systems/game-flow.ts -> js/systems/grenades.ts -> js/systems/enemy-ai.ts`
- 3-file cycle: `js/systems/grenades.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/grenades.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`

## Hyperedges (group relationships)

- **Lobby to match flow** — multiplayer_lobby_loadouts, multiplayer_lobby_countdown, multiplayer_bots, multiplayer_quick_match [EXTRACTED 1.00]
- **Multiplayer network stack** — multiplayer_host_server, multiplayer_peerjs_signalling, multiplayer_star_topology, multiplayer_room_directory [EXTRACTED 1.00]

## Communities (160 total, 30 thin omitted)

### Community 0 - "bomb-sites cluster"

Cohesion: 0.04
Nodes (58): clearGlass(), addMesh(), addProp(), addRotatedBoxCollider(), applyAtmosphere(), applyMap(), asphaltMat, barrierMat (+50 more)

### Community 1 - "finishWeaponHandSwitch cluster"

Cohesion: 0.04
Nodes (67): getArmorUseProgress(), aimTmp, aimToBodyFrame(), AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L (+59 more)

### Community 2 - "armor-plate cluster"

Cohesion: 0.08
Nodes (47): centroid(), getBombSites(), clamp(), site(), MapDefinition, base, LogConn, pose (+39 more)

### Community 3 - "Host cluster"

Cohesion: 0.07
Nodes (50): CAMERA_MODES, getLoadout(), getVoiceChat(), startRoomVoice(), stopRoomVoice(), teamColor(), backToLobby(), buildOverlays() (+42 more)

### Community 4 - "setLampRing cluster"

Cohesion: 0.09
Nodes (36): AudioPosition, ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume(), SoundBank, SoundCue, sounds, calls (+28 more)

### Community 5 - "clearImpacts cluster"

Cohesion: 0.07
Nodes (39): DB_NAME, DEFAULT_EMBLEM, defaultPrefs(), defaultProfile(), emit(), flushStore(), isNetMode(), isRecord() (+31 more)

### Community 6 - "getWorldFirearmModel cluster"

Cohesion: 0.09
Nodes (46): shatterGlassAt(), getEnemyRenderResources(), setEnemyHitFlash(), selectWorldPistolMuzzle(), TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatarDamaged() (+38 more)

### Community 7 - "CameraMode cluster"

Cohesion: 0.05
Nodes (44): LEG, ASSAULT_DIR, ASSAULT_GRIP, ASSAULT_TOP, AvatarPose, AvatarState, _basis, _bx (+36 more)

### Community 8 - "toListenerSpace cluster"

Cohesion: 0.07
Nodes (9): MatchSearch, Session, Call, Connection, FakePeer, setup(), VoiceChat, close() (+1 more)

### Community 9 - "shatterGlassAt cluster"

Cohesion: 0.08
Nodes (19): LineupMember, BODY_CLASS, createMiniPlate(), FADE_MS, hasTeam(), isTeamLobby(), lobbyLayout(), lobbyTeam() (+11 more)

### Community 10 - "addHands cluster"

Cohesion: 0.12
Nodes (36): finishWeaponHandSwitch(), gunGroup, toggleWeaponHand(), createMagAmmo(), createWeaponState(), game, getEquippedWeapon(), initialLoadout (+28 more)

### Community 11 - "enemy cluster"

Cohesion: 0.06
Nodes (40): animateWalk(), armIK(), AXIS_X, AXIS_Y, canSeePlayer(), clamp1(), _dir, EnemyEye (+32 more)

### Community 12 - "lineup cluster"

Cohesion: 0.07
Nodes (42): addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), contactEnd(), contactVel (+34 more)

### Community 13 - "raycaster cluster"

Cohesion: 0.08
Nodes (40): acquireParticle(), addDecal(), Decal, DECAL_CAP, DECAL_FADE, DECAL_LIFE, decalQuat, decalRoll (+32 more)

### Community 14 - "impacts cluster"

Cohesion: 0.09
Nodes (29): GameMode, PlayerInfo, RoundState, SessionOptions, aliveCounts(), bombView(), team(), buildRoundHudView() (+21 more)

### Community 15 - "raycaster cluster"

Cohesion: 0.08
Nodes (33): PlayerState, WindowDef, BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd() (+25 more)

### Community 16 - "BOMB_ROUNDS cluster"

Cohesion: 0.08
Nodes (32): applyHeDamage(), aimDirection, beginSpectate(), getMpRoundRemainingMs(), getMultiplayerEnemyTargets(), getMyTeam(), getOverlay(), isFriendly() (+24 more)

### Community 17 - "CAMERA_MODES cluster"

Cohesion: 0.07
Nodes (35): EnemyUserData, applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge() (+27 more)

### Community 18 - "audio.test cluster"

Cohesion: 0.09
Nodes (37): accelerateToward(), AIR_ACCEL, airAccelerate(), applyFriction(), applyLanding(), COYOTE_TIME, createLandingState(), GROUND_ACCEL_SPRINT (+29 more)

### Community 19 - "EnemyUserData cluster"

Cohesion: 0.06
Nodes (37): _dir, _f, FINGER_LEN, _g, _gf, _gp, GRIP, GripSpec (+29 more)

### Community 20 - "armor-viewmodel cluster"

Cohesion: 0.09
Nodes (22): fake, FakeConnection, FakePeer, lobby, Emitter, Events, createPeer(), describePeerError() (+14 more)

### Community 22 - "enemies cluster"

Cohesion: 0.13
Nodes (36): playTone(), getAvatar(), setAvatarDowned(), expireStaleBombAction(), syncBombHoldAction(), bindDowned(), bleedLeft(), canActLocally() (+28 more)

### Community 23 - "pickSpawn cluster"

Cohesion: 0.18
Nodes (33): cleanName(), isFirearmKey(), isHoldActionKind(), isRecord(), isRoundEndReason(), isRoundPhase(), isVisibility(), isWeaponKey() (+25 more)

### Community 24 - "REVIVE_TIME_MS cluster"

Cohesion: 0.08
Nodes (4): canTargetDrop(), getPoseEyeY(), ClientMsg, HostSession

### Community 25 - ".clear cluster"

Cohesion: 0.06
Nodes (22): LobbyState, PoseState, WeaponPose, Snapshot, config, fake, FakeConnection, FakePeer (+14 more)

### Community 26 - "bomb cluster"

Cohesion: 0.09
Nodes (36): damagePlayer(), getMpGameMode(), getMultiplayerOpponents(), leaveMultiplayer(), ammoEl, armorBreakEl, clearDamageDirections(), crosshairEl (+28 more)

### Community 27 - "updateGlass cluster"

Cohesion: 0.13
Nodes (30): findSpawnSpot(), createRoom(), pickSpawn(), spotIsClear(), getWeaponDropPositionAt(), blocksWorldMove(), collidesWithWall(), wallPenetration() (+22 more)

### Community 28 - "hideArmorViewmodel cluster"

Cohesion: 0.12
Nodes (28): toListenerSpace(), beepInterval(), bindBombHold(), bombDisposables, bombHoldCandidate(), BombHoldState, buildBomb(), buildSite() (+20 more)

### Community 29 - "getAvatarList cluster"

Cohesion: 0.09
Nodes (20): Client, connectedClient(), DEFAULT_GAME_MODE, GrenadeThrow, isCameraMode(), isGameMode(), WeaponAction, joinRoom() (+12 more)

### Community 30 - "corpses cluster"

Cohesion: 0.12
Nodes (33): getProfile(), updatePrefs(), backToMainMenu(), buildCameraPicker(), buildGameModePicker(), button(), cancelQuickMatch(), clampInt() (+25 more)

### Community 31 - "player cluster"

Cohesion: 0.11
Nodes (24): camera, DOWNED_SPEED_MUL, setLocalDownedFlag(), f, input, f, f, t (+16 more)

### Community 32 - "client cluster"

Cohesion: 0.09
Nodes (29): damageGlass(), DualPistol, alertEnemiesNear(), alertEnemy(), isHoldActionActive(), castThroughGlass(), fireGun(), FlashMesh (+21 more)

### Community 33 - "GAME_MODE_NAMES cluster"

Cohesion: 0.12
Nodes (27): isSkinKey(), bindArrowNavigation(), bindMatchNavigation(), choiceName(), closeDialog(), closeLoadoutDialog(), Inspect, KIT_ICON_PATHS (+19 more)

### Community 34 - "StageEnvironment cluster"

Cohesion: 0.13
Nodes (24): LOBBY_COUNTDOWN_MS, CAMERA_LABELS, errText(), formatClock(), formatElapsed(), goalText(), modeOf(), netLabel() (+16 more)

### Community 35 - "GlassPane cluster"

Cohesion: 0.11
Nodes (26): lookBy(), updatePlayer(), getRecoilKick(), getSpreadScale(), getViewAngles(), kickScale(), patternFor(), recordShot() (+18 more)

### Community 36 - "bunker cluster"

Cohesion: 0.09
Nodes (22): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H, LampFixture, LAMPS, pointLights, setLampRing() (+14 more)

### Community 37 - "matchmaking cluster"

Cohesion: 0.09
Nodes (18): defaultDeps, MatchmakingDeps, MatchmakingStatus, QuickMatchPrefs, rankRooms(), SEARCH_CREATE_AFTER_MS, SEARCH_POLL_MS, deps() (+10 more)

### Community 38 - "getQuality cluster"

Cohesion: 0.12
Nodes (20): addGrenade(), release(), spawnRemoteGrenade(), throwGrenade(), updateControl(), consumeLoadoutUnlock(), isLoadoutPickerOpen(), isLoadoutWindowOpen() (+12 more)

### Community 39 - "third-person-camera cluster"

Cohesion: 0.11
Nodes (28): candidates(), cycleSpectateTarget(), desired, dir, getSpectateTargetId(), isSpectating(), lookAt, lookMatrix (+20 more)

### Community 40 - "getSelectedMapKey cluster"

Cohesion: 0.10
Nodes (26): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+18 more)

### Community 41 - "setAvatarDowned cluster"

Cohesion: 0.08
Nodes (24): addShard(), blastGlass(), buildFragments(), createGlassPane(), GLASS_GRAVITY, GlassPane, makeShardMaterial(), paneMat (+16 more)

### Community 42 - "buildHand cluster"

Cohesion: 0.09
Nodes (29): bone(), buildHand(), addBatmanGauntlet(), addHandDetails(), buildHand(), buildWeaponPalm(), buildArm(), buildHand() (+21 more)

### Community 43 - "animations cluster"

Cohesion: 0.12
Nodes (26): hideArmorViewmodel(), ARMOR_USE_TIME, ArmorPickup, cancelArmorUse(), canUseArmorPlate(), collectPickup(), cue, finishArmorUse() (+18 more)

### Community 44 - "AudioPosition cluster"

Cohesion: 0.22
Nodes (24): addHands(), at(), ball(), cyl(), buildAug(), olive, buildAR(), REST (+16 more)

### Community 45 - "EnemyUserData cluster"

Cohesion: 0.13
Nodes (25): updateSlideLegs(), getDualPistols(), getWeaponRestPosition(), knifeViewmodel, models, poseKnifeHands(), requestedHand, setActiveWeaponModel() (+17 more)

### Community 46 - "host-modes.test cluster"

Cohesion: 0.16
Nodes (23): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+15 more)

### Community 47 - "quality cluster"

Cohesion: 0.15
Nodes (27): clearImpacts(), hideSlideLegs(), applyStoredLoadout(), setPlateAppliedHandler(), endGame(), resetGame(), startGame(), cancelGrenadeThrow() (+19 more)

### Community 48 - "QualityName cluster"

Cohesion: 0.13
Nodes (23): LogConn, pose, DOWNED_MAX_HIT, LOW_HEALTH_FRACTION, MAX_ARMOR_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC (+15 more)

### Community 49 - "spatial cluster"

Cohesion: 0.15
Nodes (20): parseLoadout(), storeState, isWeaponCustomization(), isGrenadeKind(), isKitKey(), KIT_KEYS, KitKey, KITS (+12 more)

### Community 50 - "hit-reactions cluster"

Cohesion: 0.15
Nodes (23): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotLayout, SlotMember (+15 more)

### Community 51 - "currentLoadout cluster"

Cohesion: 0.10
Nodes (16): renderer, boot(), booted, calls, updateHandStyle(), initStore(), createUpdateHandler(), animate() (+8 more)

### Community 52 - "loadout-panel cluster"

Cohesion: 0.08
Nodes (13): pose, makeHost(), MockConn, pose, HostConn, conn(), MockConn, pose (+5 more)

### Community 53 - "player-card cluster"

Cohesion: 0.13
Nodes (25): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+17 more)

### Community 54 - "ui/hud cluster"

Cohesion: 0.10
Nodes (25): applyReloadPose(), ease(), _grip, HAND, HAND_NO_BOLT, HandPoint, MAG_GRIP, MagState (+17 more)

### Community 55 - "hasTeam cluster"

Cohesion: 0.16
Nodes (12): buildGrenadeIcon(), buildKitIcon(), currentLoadout(), el(), LoadoutPanelElement, LoadoutSummaryElement, weapon(), loadoutWithKit() (+4 more)

### Community 56 - "LineupMember cluster"

Cohesion: 0.14
Nodes (16): ARM, EnemyRenderResources, FLASH_FRONT_GEO, FLASH_SIDE_GEO, HitZone, renderResources, getSpiderWebTexture(), AddHandsOptions (+8 more)

### Community 57 - "glass cluster"

Cohesion: 0.12
Nodes (5): host(), room(), Host, isWalkingOverDrop(), makeHost()

### Community 58 - "hands cluster"

Cohesion: 0.08
Nodes (25): AXES, Body, ContactPoint, Corpse, CorpseDebugBody, corpses, Joint, ju (+17 more)

### Community 59 - "emitter cluster"

Cohesion: 0.12
Nodes (24): Blast, blasts, canBodyGeo, clearGrenadeEffects(), cloudDensity(), clouds, fireballGeo, getBlindAmount() (+16 more)

### Community 60 - "el cluster"

Cohesion: 0.12
Nodes (22): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+14 more)

### Community 61 - "enemies cluster"

Cohesion: 0.16
Nodes (18): castImpactRay(), getImpactTargets(), PingTarget, sendMultiplayerPing(), acceptPing(), clearPings(), direction, makeBar() (+10 more)

### Community 62 - ".setLoadout cluster"

Cohesion: 0.11
Nodes (17): decorateWeapon(), Mounts, MOUNTS, named(), buildFirearmModel(), displayHeldFirearm(), dualPistolModels, existingModels (+9 more)

### Community 63 - "package.json cluster"

Cohesion: 0.11
Nodes (22): QUALITY_NAMES, QUALITY_PRESETS, openDialog(), Keybind, KEYBIND_GROUPS, KeybindGroup, buildSettingsPanel(), CATEGORY_INFO (+14 more)

### Community 64 - "tsconfig.json cluster"

Cohesion: 0.12
Nodes (13): onStoreChange(), buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId() (+5 more)

### Community 65 - "buildEnemyModel cluster"

Cohesion: 0.15
Nodes (17): createLobbyLineup(), LineupStageFactory, placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette(), PlateInfo, setOpenPlateSearching() (+9 more)

### Community 66 - "GameState cluster"

Cohesion: 0.18
Nodes (3): lineupTeam(), LobbyLineup, LobbyLineupElement

### Community 67 - "MenuStageMode cluster"

Cohesion: 0.11
Nodes (18): raycaster, glassTargets, _a, arm, _b, _dir, glove, handGrenades (+10 more)

### Community 70 - "conn cluster"

Cohesion: 0.14
Nodes (14): REVIVE_TIME_MS, ActiveHoldAction, beginHoldAction(), getHoldActionCandidate(), HOLD_ACTION_TIME_MS, HoldActionCandidate, HoldActionProvider, HoldActionSender (+6 more)

### Community 71 - "main cluster"

Cohesion: 0.14
Nodes (15): getAvatarList(), getMpRound(), isFriendlyTeam(), getPings(), dot(), dpr, GameMinimapElement, getMinimap() (+7 more)

### Community 72 - "traversal-hands cluster"

Cohesion: 0.26
Nodes (12): DEFAULT_MAP, isMapKey(), MAP_KEYS, MAPS, getSelectedMapKey(), setSelectedMap(), MapKey, getPrefs() (+4 more)

### Community 73 - "session-lifecycle.test cluster"

Cohesion: 0.10
Nodes (19): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDINGS, DoorSpec, DOWNTOWN_PITS (+11 more)

### Community 74 - "shooting.test cluster"

Cohesion: 0.15
Nodes (8): TeamId, Avatar, RosterEntry, SkinKey, PlayerProfile, BombBinding, ReviveCandidate, ReviveViewer

### Community 75 - "lineup-environment cluster"

Cohesion: 0.15
Nodes (12): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+4 more)

### Community 76 - "ref_bun cluster"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 77 - "Session cluster"

Cohesion: 0.14
Nodes (8): conn(), setup(), advance(), goLive(), join(), join(), conn(), setup()

### Community 78 - "revive-markers cluster"

Cohesion: 0.15
Nodes (5): DEFAULT_SKIN, SKIN_KEYS, SKINS, buildCharacterPanel(), CharacterPanelElement

### Community 79 - "audio cluster"

Cohesion: 0.17
Nodes (17): awayDir, isDeathCamActive(), isDeathCamComplete(), lookAt, Phase, resetDeathCam(), setKillerLabel(), smooth() (+9 more)

### Community 80 - "maps/definitions cluster"

Cohesion: 0.12
Nodes (5): GameFpsCounterElement, GameHudElement, loaded, GameMenuElement, GameScopeElement

### Community 81 - "lineup-slots cluster"

Cohesion: 0.14
Nodes (18): devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5, @types/three@0.160, typescript@^7.0.2, vitest@^5.1.2, @vitest/coverage-v8@5.1.2 (+10 more)

### Community 82 - "el cluster"

Cohesion: 0.14
Nodes (14): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), playNoise() (+6 more)

### Community 83 - "collision cluster"

Cohesion: 0.12
Nodes (16): areReviveHandsVisible(), bomb, dark, forward, leftArm, leftHand, metal, place() (+8 more)

### Community 84 - "DOWNTOWN cluster"

Cohesion: 0.20
Nodes (9): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, FOUNDRY, FOUNDRY_INTERIOR, border(), lowWall() (+1 more)

### Community 85 - "shell cluster"

Cohesion: 0.23
Nodes (5): GameState, gunsmithExtent(), LoadoutWeaponPreviewElement, webglAvailable(), WeaponCustomization

### Community 86 - "ui/scope cluster"

Cohesion: 0.20
Nodes (3): el(), MatchSearchElement, RoomBrowserElement

### Community 87 - "materials cluster"

Cohesion: 0.15
Nodes (10): act(), enterLobby(), hooks, hud, lineupState, press(), shellState, store (+2 more)

### Community 88 - "LobbyState cluster"

Cohesion: 0.15
Nodes (14): createGrenadeCounts(), FLASH_MAX_BLIND, FLASH_RADIUS, GRENADE_KINDS, GRENADE_MAX_SPEED, GRENADE_THROW_SPEED, GrenadeCounts, GrenadeDef (+6 more)

### Community 89 - "LOW_HEALTH_FRACTION cluster"

Cohesion: 0.16
Nodes (9): vite@^8.4.1, vite, isTestFile(), lanUrls(), startLanServer(), characterPortraits(), lanPort, multiplayerProxy (+1 more)

### Community 90 - "session-host.test cluster"

Cohesion: 0.23
Nodes (12): clearReviveMarkers(), createMarker(), disposeMarker(), draw(), getReviveMarkerIds(), Marker, markers, markerScale() (+4 more)

### Community 91 - "armIK cluster"

Cohesion: 0.15
Nodes (12): Web Components UI, Host server (bun run dev / bun start), LAN multiplayer URL printing, PeerJS signalling endpoint (/net/peerjs), Quick match (findMatch), Room directory (/lan/rooms), WebRTC star topology with host as hub, First- and third-person cameras (+4 more)

### Community 92 - "loadout-preview cluster"

Cohesion: 0.18
Nodes (11): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+3 more)

### Community 93 - "armor-pickups cluster"

Cohesion: 0.18
Nodes (13): BuildingParts, BuildingSpec, BombSiteDef, GroundRect, MapStyle, MapTheme, PitDef, PropKind (+5 more)

### Community 94 - "Avatar cluster"

Cohesion: 0.20
Nodes (11): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg(), disposeEnemyModel(), EnemyUserData, bodyOffset (+3 more)

### Community 95 - "lanUrls cluster"

Cohesion: 0.23
Nodes (9): GRENADE_STEP, GrenadeBody, GrenadeWorld, simulateGrenade(), stepGrenade(), world, LiveGrenade, GRENADE_GRAVITY (+1 more)

### Community 96 - "downed-pose cluster"

Cohesion: 0.15
Nodes (9): Dual, DualPistol, f, Flash, InstallOptions, makeDual(), make(), makeFlash() (+1 more)

### Community 97 - "recoil cluster"

Cohesion: 0.36
Nodes (12): updateGlass(), updateDeathSequence(), prepareGrenade(), updateGrenades(), isLocalDead(), isRoundFrozen(), hideThirdPersonAvatar(), update() (+4 more)

### Community 98 - "weapon-icon cluster"

Cohesion: 0.32
Nodes (9): player, MAX_HP, clamp(), damageLocalPlayer(), getLastLocalDamageAt(), noteLocalDamage(), resetLocalVitals(), setLocalVitals() (+1 more)

### Community 99 - "catalog cluster"

Cohesion: 0.24
Nodes (10): brushed(), fabricWeave(), getWeaponMaterials(), paint(), roughness(), rowNoise, skinPores(), stipple() (+2 more)

### Community 100 - "killEnemy cluster"

Cohesion: 0.19
Nodes (12): clearCorpses(), getCorpseDebug(), removeCorpse(), syncCorpse(), f, FakeMaterial, makeRig(), material() (+4 more)

### Community 101 - "armor-meter cluster"

Cohesion: 0.35
Nodes (3): el(), SettingsPanelElement, show()

### Community 102 - "dialog-picker cluster"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 103 - "getCorpseDebug cluster"

Cohesion: 0.33
Nodes (10): clearGrenadeDrops(), drops, interactGrenadeDrop(), nearby(), setGrenadePickupSender(), swapTarget(), syncGrenadeDrops(), f (+2 more)

### Community 104 - ".oxlintrc.json cluster"

Cohesion: 0.20
Nodes (6): MenuStageMode, msg, stage, MenuLayout, MenuScreen, MenuTab

### Community 105 - "scripts cluster"

Cohesion: 0.26
Nodes (10): eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, normalizeKey(), onKeyDown(), overlayHidden(), overlayHost() (+2 more)

### Community 106 - "ref_node_child_process cluster"

Cohesion: 0.27
Nodes (10): buildKnife(), buildHeadshotIcon(), buildWeaponIcon(), camera, getRenderer(), scene, urls, weaponFallbackLabel() (+2 more)

### Community 107 - "glass.test cluster"

Cohesion: 0.25
Nodes (10): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), prefetchMultiplayer() (+2 more)

### Community 108 - "shell.test cluster"

Cohesion: 0.20
Nodes (10): game-fps-counter element (hidden by default), game-hud element, game-menu element (id msg), Shooty game page (index.html), game-scope element, js/main.ts module entry point, assets/styles.css stylesheet, touch-controls element (+2 more)

### Community 109 - "constants cluster"

Cohesion: 0.24
Nodes (6): getDownedPlayers(), bind(), f, Handler, info(), makeSession()

### Community 110 - "HoldAction cluster"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 111 - "fakeLocalStorage cluster"

Cohesion: 0.27
Nodes (4): getHoldActionPrompt(), HoldActionPromptElement, HoldPromptState, HoldPromptTone

### Community 112 - "ui/hud.test cluster"

Cohesion: 0.33
Nodes (4): el(), MenuShell, MenuShellElement, MenuAction

### Community 113 - "footsteps cluster"

Cohesion: 0.28
Nodes (3): HoldAction, poseDistance(), HoldActionKind

### Community 115 - "dependencies cluster"

Cohesion: 0.28
Nodes (7): DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 116 - "Runtime-generated textures cluster"

Cohesion: 0.31
Nodes (5): ArmorMeterElement, flashArmorMeterBreak(), getMeter(), SEGMENTS, setArmorMeter()

### Community 117 - "toggleWeaponHand cluster"

Cohesion: 0.32
Nodes (7): makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), windowRanges(), pitRails(), rail()

### Community 119 - "Multiplayer networking cluster"

Cohesion: 0.39
Nodes (8): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), V()

### Community 120 - "Five arenas cluster"

Cohesion: 0.32
Nodes (8): blindLocalPlayer(), popFlash(), detonate(), flashEnemies(), flashViewer(), hasBlastSightToGlass(), hasLineOfSight(), flashStrength()

### Community 121 - "Web Components UI cluster"

Cohesion: 0.39
Nodes (6): TraversalKind, bump(), smooth(), KINDS, traversalCameraOffset(), TraversalViewOffset

### Community 123 - "Private rooms cluster"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 124 - "Lobby loadouts and spawn inventory cluster"

Cohesion: 0.25
Nodes (8): scripts, build, dev, format, lint, start, test, test:coverage

### Community 125 - "Strict TypeScript cluster"

Cohesion: 0.38
Nodes (7): applyImpulse(), collideGround(), collidePair(), collideWalls(), limitJoint(), solveJoint(), step()

### Community 126 - "Vitest tests for new behavior and bug fixes cluster"

Cohesion: 0.33
Nodes (3): freePort(), listing, start()

### Community 127 - "Audio files cluster"

Cohesion: 0.40
Nodes (4): JUNGLE, JUNGLE_PROPS, JUNGLE_WALLS, PropDef

### Community 128 - "Character models cluster"

Cohesion: 0.60
Nodes (5): findMatch(), fail(), poll(), settle(), status()

### Community 129 - "Community 129"

Cohesion: 0.47
Nodes (5): action(), actionLabels(), labels(), fixtures, shell()

### Community 130 - "Community 130"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 131 - "Community 131"

Cohesion: 0.33
Nodes (5): Host-simulated lobby bots, Lobby 10s start countdown, Lobby loadouts and ready-up, Kits and loadouts, Weapon catalog and handling

### Community 132 - "Community 132"

Cohesion: 0.40
Nodes (3): DOWNTOWN, BUILDING_FOOTPRINTS, Rect

### Community 133 - "Community 133"

Cohesion: 0.40
Nodes (5): dependencies, dexie@^4.4.7, peerjs@^1.5.5, three@0.160.0, dexie

### Community 134 - "Community 134"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 138 - "Community 138"

Cohesion: 0.50
Nodes (3): f, hookCalls, tabHandler

## Knowledge Gaps

- **36 isolated node(s):** `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio`, `Web Components UI`, `Strict TypeScript` (+31 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1153 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **30 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `LineupMember cluster` to `bomb-sites cluster`, `finishWeaponHandSwitch cluster`, `getWorldFirearmModel cluster`, `CameraMode cluster`, `addHands cluster`, `enemy cluster`, `lineup cluster`, `raycaster cluster`, `raycaster cluster`, `BOMB_ROUNDS cluster`, `CAMERA_MODES cluster`, `audio.test cluster`, `EnemyUserData cluster`, `bomb cluster`, `updateGlass cluster`, `hideArmorViewmodel cluster`, `player cluster`, `client cluster`, `GlassPane cluster`, `bunker cluster`, `third-person-camera cluster`, `getSelectedMapKey cluster`, `setAvatarDowned cluster`, `buildHand cluster`, `animations cluster`, `AudioPosition cluster`, `EnemyUserData cluster`, `host-modes.test cluster`, `quality cluster`, `hit-reactions cluster`, `currentLoadout cluster`, `player-card cluster`, `ui/hud cluster`, `hands cluster`, `emitter cluster`, `el cluster`, `enemies cluster`, `.setLoadout cluster`, `MenuStageMode cluster`, `conn cluster`, `lineup-environment cluster`, `audio cluster`, `lineup-slots cluster`, `el cluster`, `collision cluster`, `shell cluster`, `session-host.test cluster`, `loadout-preview cluster`, `Avatar cluster`, `downed-pose cluster`, `weapon-icon cluster`, `catalog cluster`, `killEnemy cluster`, `dialog-picker cluster`, `getCorpseDebug cluster`, `ref_node_child_process cluster`, `constants cluster`, `HoldAction cluster`, `dependencies cluster`, `Community 129`, `Community 133`?**
  _High betweenness centrality (0.126) - this node is a cross-community bridge._
- **What connects `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio` to the rest of the system?**
  _36 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `bomb-sites cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.036231884057971016 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `player cluster` to `armor-plate cluster`, `Host cluster`, `setLampRing cluster`, `clearImpacts cluster`, `getWorldFirearmModel cluster`, `CameraMode cluster`, `toListenerSpace cluster`, `shatterGlassAt cluster`, `addHands cluster`, `enemy cluster`, `lineup cluster`, `raycaster cluster`, `impacts cluster`, `raycaster cluster`, `BOMB_ROUNDS cluster`, `CAMERA_MODES cluster`, `audio.test cluster`, `armor-viewmodel cluster`, `pickSpawn cluster`, `.clear cluster`, `updateGlass cluster`, `hideArmorViewmodel cluster`, `getAvatarList cluster`, `client cluster`, `GAME_MODE_NAMES cluster`, `StageEnvironment cluster`, `GlassPane cluster`, `bunker cluster`, `matchmaking cluster`, `getQuality cluster`, `third-person-camera cluster`, `getSelectedMapKey cluster`, `setAvatarDowned cluster`, `animations cluster`, `AudioPosition cluster`, `host-modes.test cluster`, `quality cluster`, `QualityName cluster`, `spatial cluster`, `hit-reactions cluster`, `currentLoadout cluster`, `loadout-panel cluster`, `player-card cluster`, `ui/hud cluster`, `LineupMember cluster`, `el cluster`, `enemies cluster`, `.setLoadout cluster`, `tsconfig.json cluster`, `buildEnemyModel cluster`, `conn cluster`, `main cluster`, `traversal-hands cluster`, `revive-markers cluster`, `audio cluster`, `maps/definitions cluster`, `lineup-slots cluster`, `el cluster`, `DOWNTOWN cluster`, `materials cluster`, `LobbyState cluster`, `LOW_HEALTH_FRACTION cluster`, `session-host.test cluster`, `loadout-preview cluster`, `lanUrls cluster`, `downed-pose cluster`, `weapon-icon cluster`, `killEnemy cluster`, `getCorpseDebug cluster`, `.oxlintrc.json cluster`, `constants cluster`, `fakeLocalStorage cluster`, `dependencies cluster`, `Web Components UI cluster`, `Vitest tests for new behavior and bug fixes cluster`, `Audio files cluster`, `Community 129`, `Community 130`, `Community 132`, `Community 138`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Should `finishWeaponHandSwitch cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.03994732221246708 - nodes in this community are weakly interconnected._
- **Why does `TeamId` connect `shooting.test cluster` to `armor-plate cluster`, `Host cluster`, `getWorldFirearmModel cluster`, `CameraMode cluster`, `toListenerSpace cluster`, `shatterGlassAt cluster`, `impacts cluster`, `BOMB_ROUNDS cluster`, `armor-viewmodel cluster`, `.constructor cluster`, `enemies cluster`, `pickSpawn cluster`, `updateGlass cluster`, `hideArmorViewmodel cluster`, `getAvatarList cluster`, `StageEnvironment cluster`, `third-person-camera cluster`, `QualityName cluster`, `hit-reactions cluster`, `buildEnemyModel cluster`, `.send cluster`, `Client cluster`, `HoldActionPromptElement cluster`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `armor-plate cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.07706766917293233 - nodes in this community are weakly interconnected._
