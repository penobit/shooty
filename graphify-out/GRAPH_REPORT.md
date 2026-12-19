# Graph Report - shooty (2026-12-19)

## Corpus Check

- 316 files · ~227,711 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 1, .lock 1)

## Summary

- 3035 nodes · 8486 edges · 147 communities (123 shown, 24 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 147 edges (avg confidence: 0.85)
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
- HoldActionPromptElement cluster
- dependencies cluster
- Runtime-generated textures cluster
- toggleWeaponHand cluster
- icons cluster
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
- Community 137
- Community 138
- Community 139
- Community 140
- Community 141
- Community 142
- Community 143

## God Nodes (most connected - your core abstractions)

1. `vitest` - 130 edges
2. `three` - 116 edges
3. `Host` - 94 edges
4. `TeamId` - 50 edges
5. `updatePlayer()` - 45 edges
6. `shoot()` - 38 edges
7. `game` - 38 edges
8. `getGroundHeight()` - 36 edges
9. `camera` - 34 edges
10. `player` - 34 edges

## Surprising Connections (you probably didn't know these)

- `Entry` --references--> `RoomListing` [EXTRACTED]
  server/lan-server.ts → js/net/protocol.ts
- `ReviveCandidate` --references--> `TeamId` [EXTRACTED]
  js/systems/downed.ts → js/net/protocol.ts
- `ReviveViewer` --references--> `TeamId` [EXTRACTED]
  js/systems/downed.ts → js/net/protocol.ts
- `SpectateCandidate` --references--> `TeamId` [EXTRACTED]
  js/systems/spectate.ts → js/net/protocol.ts
- `QuickMatchPrefs` --references--> `GameMode` [EXTRACTED]
  js/net/matchmaking.ts → js/net/protocol.ts

## Import Cycles

- 2-file cycle: `js/systems/traversal-path.ts -> js/systems/traversal.ts -> js/systems/traversal-path.ts`
- 2-file cycle: `js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 2-file cycle: `js/systems/mp-game.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 2-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/ads.ts`
- 3-file cycle: `js/entities/glass.ts -> js/world/collision.ts -> js/world/map.ts -> js/entities/glass.ts`
- 3-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 3-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/armor.ts`
- 3-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 3-file cycle: `js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 3-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 4-file cycle: `js/systems/ads.ts -> js/systems/input.ts -> js/systems/weapon-actions.ts -> js/systems/weapon-inspect.ts -> js/systems/ads.ts`
- 4-file cycle: `js/systems/death-cam.ts -> js/ui/scope.ts -> js/systems/input.ts -> js/systems/mp-game.ts -> js/systems/death-cam.ts`
- 4-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/downed.ts -> js/systems/armor.ts`
- 4-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/weapon-actions.ts -> js/systems/armor.ts`
- 4-file cycle: `js/systems/armor.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts -> js/systems/armor.ts`
- 4-file cycle: `js/systems/input.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/input.ts`
- 4-file cycle: `js/systems/downed.ts -> js/systems/input.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/systems/downed.ts`
- 4-file cycle: `js/net/remote-players.ts -> js/systems/enemy-ai.ts -> js/systems/game-flow.ts -> js/systems/pings.ts -> js/net/remote-players.ts`
- 4-file cycle: `js/systems/mp-game.ts -> js/systems/weapon-drops.ts -> js/systems/weapon-actions.ts -> js/ui/hud.ts -> js/systems/mp-game.ts`
- 4-file cycle: `js/net/remote-players.ts -> js/systems/enemy-ai.ts -> js/ui/hud.ts -> js/systems/mp-game.ts -> js/net/remote-players.ts`

## Hyperedges (group relationships)

- **Hosted multiplayer match flow** — multiplayer_peerjs_signalling, multiplayer_webrtc_star_topology, multiplayer_room_directory, multiplayer_quick_match, multiplayer_lobby_ready_up [EXTRACTED 1.00]

## Communities (147 total, 24 thin omitted)

### Community 0 - "bomb-sites cluster"

Cohesion: 0.06
Nodes (49): audio, calls, setup, cleanName(), isFirearmKey(), isHoldActionKind(), isRecord(), isRoundEndReason() (+41 more)

### Community 1 - "finishWeaponHandSwitch cluster"

Cohesion: 0.05
Nodes (56): base, LogConn, pose, SITES, canTargetDrop(), MockConn, pose, getPoseEyeY() (+48 more)

### Community 2 - "armor-plate cluster"

Cohesion: 0.04
Nodes (63): clearGlass(), setArenaHalf(), getWeaponDropPositionAt(), worldUV(), addMesh(), addProp(), addRotatedBoxCollider(), applyAtmosphere() (+55 more)

### Community 3 - "Host cluster"

Cohesion: 0.06
Nodes (47): raycaster, selectWorldPistolMuzzle(), alertEnemiesNear(), alertEnemy(), animateWalk(), armIK(), AXIS_X, AXIS_Y (+39 more)

### Community 4 - "setLampRing cluster"

Cohesion: 0.13
Nodes (39): finishWeaponHandSwitch(), applyStoredLoadout(), createMagAmmo(), createWeaponState(), game, GameState, getEquippedWeapon(), initialLoadout (+31 more)

### Community 5 - "clearImpacts cluster"

Cohesion: 0.07
Nodes (44): updateSlideLegs(), getDualPistols(), getWeaponRestPosition(), poseKnifeHands(), setActiveWeaponModel(), updateWeaponHand(), applyReloadPose(), ease() (+36 more)

### Community 6 - "getWorldFirearmModel cluster"

Cohesion: 0.04
Nodes (47): PRONE_BODY_ANGLE, PRONE_BODY_LIFT, aimTmp, AIR_FALL_EXT_L, AIR_FALL_EXT_R, AIR_FALL_L, AIR_FALL_R, AIR_RISE_L (+39 more)

### Community 7 - "CameraMode cluster"

Cohesion: 0.08
Nodes (39): DB_NAME, DEFAULT_EMBLEM, defaultPrefs(), defaultProfile(), emit(), flushStore(), isNetMode(), isRecord() (+31 more)

### Community 8 - "toListenerSpace cluster"

Cohesion: 0.17
Nodes (35): addHands(), at(), ball(), cyl(), rbox(), UP, buildAug(), olive (+27 more)

### Community 9 - "shatterGlassAt cluster"

Cohesion: 0.07
Nodes (42): getWorldFirearmModel(), addSoloDrop(), aimAtDrop(), applyArrivalAnim(), arm, axis, canSeeDrop(), contactVel (+34 more)

### Community 10 - "addHands cluster"

Cohesion: 0.06
Nodes (39): dependencies, dexie@^4.4.7, peerjs@^1.5.5, three@0.160.0, devDependencies, fake-indexeddb@^6.2.9, jsdom@^31.0.1, @types/bun@^1.4.5 (+31 more)

### Community 11 - "enemy cluster"

Cohesion: 0.10
Nodes (40): disposeEnemyModel(), getEnemyRenderResources(), setEnemyHitFlash(), buildKnife(), TEAM_COLORS, advanceTraversal(), applyAvatarStyle(), avatarDamaged() (+32 more)

### Community 12 - "lineup cluster"

Cohesion: 0.11
Nodes (35): scene, createEnemy(), enemies, ENEMY_ARMOR, findSpawnSpot(), SPAWN_DISTANCES, spawnEnemies(), SpawnSpot (+27 more)

### Community 13 - "raycaster cluster"

Cohesion: 0.08
Nodes (38): acquireParticle(), addDecal(), Decal, DECAL_CAP, DECAL_FADE, DECAL_LIFE, decalQuat, decalRoll (+30 more)

### Community 14 - "impacts cluster"

Cohesion: 0.10
Nodes (21): GAME_MODE_NAMES, RoomListing, CAMERA_LABELS, el(), errText(), formatClock(), formatElapsed(), goalText() (+13 more)

### Community 15 - "raycaster cluster"

Cohesion: 0.05
Nodes (40): ARM, ASSAULT_DIR, ASSAULT_GRIP, ASSAULT_TOP, AvatarPose, AvatarState, _basis, _bx (+32 more)

### Community 16 - "BOMB_ROUNDS cluster"

Cohesion: 0.08
Nodes (39): CAMERA_MODES, buildMatchCard(), buildRoster(), group(), hostIdOf(), lineupMembers(), rosterRow(), teamCapacity() (+31 more)

### Community 17 - "CAMERA_MODES cluster"

Cohesion: 0.06
Nodes (37): _dir, _f, FINGER_LEN, _g, _gf, _gp, GRIP, GripSpec (+29 more)

### Community 18 - "audio.test cluster"

Cohesion: 0.09
Nodes (30): PlayerState, BODY_SAMPLES, bodyTopAt(), clamp01(), CLIMB_MAX_HEIGHT, detectTraversal(), farEnd(), free() (+22 more)

### Community 19 - "EnemyUserData cluster"

Cohesion: 0.10
Nodes (25): centroid(), getBombSites(), clamp(), site(), DEFAULT_MAP, isMapKey(), MAPS, MapDefinition (+17 more)

### Community 20 - "armor-viewmodel cluster"

Cohesion: 0.10
Nodes (21): fake, FakeConnection, FakePeer, lobby, Emitter, Events, createPeer(), describePeerError() (+13 more)

### Community 21 - ".constructor cluster"

Cohesion: 0.12
Nodes (30): getAvatarPosition(), aimDirection, applyRound(), beginSpectate(), bind(), emit(), flashDamage(), freezeWorld() (+22 more)

### Community 22 - "enemies cluster"

Cohesion: 0.12
Nodes (28): toListenerSpace(), beepInterval(), bindBombHold(), bombDisposables, bombHoldCandidate(), BombHoldState, buildBomb(), buildSite() (+20 more)

### Community 23 - "pickSpawn cluster"

Cohesion: 0.07
Nodes (20): Player, PoseState, WeaponPose, config, fake, FakeConnection, FakePeer, lobby (+12 more)

### Community 24 - "REVIVE_TIME_MS cluster"

Cohesion: 0.12
Nodes (28): hideArmorViewmodel(), ARMOR_USE_TIME, ArmorPickup, canUseArmorPlate(), collectPickup(), cue, finishArmorUse(), getArmorLower() (+20 more)

### Community 25 - ".clear cluster"

Cohesion: 0.08
Nodes (32): applyImpulse(), AXES, Body, collideGround(), collidePair(), collideWalls(), ContactPoint, Corpse (+24 more)

### Community 26 - "bomb cluster"

Cohesion: 0.10
Nodes (32): getMpGameMode(), ammoEl, armorBreakEl, crosshairEl, dmgDirRoot, DmgMarker, dmgMarkers, enemyCountEl (+24 more)

### Community 27 - "updateGlass cluster"

Cohesion: 0.12
Nodes (28): clearImpacts(), hideSlideLegs(), awayDir, isDeathCamActive(), lookAt, Phase, resetDeathCam(), setKillerLabel() (+20 more)

### Community 28 - "hideArmorViewmodel cluster"

Cohesion: 0.13
Nodes (26): DOWNED_MAX_HIT, LOW_HEALTH_FRACTION, MAX_ARMOR_HP, MAX_HP, PLATE_ARMOR, REGEN_DELAY_MS, REGEN_PER_SEC, clamp() (+18 more)

### Community 29 - "getAvatarList cluster"

Cohesion: 0.11
Nodes (28): candidates(), cycleSpectateTarget(), desired, dir, getSpectateTargetId(), isSpectating(), lookAt, lookMatrix (+20 more)

### Community 30 - "corpses cluster"

Cohesion: 0.08
Nodes (31): applyTraversalPose(), blendLeg(), blendQuat(), clearRoll(), CLIMB_KEYS, eulerTmp, gripLedge(), gripWeight() (+23 more)

### Community 31 - "player cluster"

Cohesion: 0.12
Nodes (26): bleedLeft(), canActLocally(), collectReviveMarkers(), DownedPlayer, downedPlayers, getDownedPlayers(), getLocalDownedStatus(), getReviveCandidate() (+18 more)

### Community 32 - "client cluster"

Cohesion: 0.10
Nodes (25): adsSpring, approach(), boom, castDir, castFraction(), desired, forward, getThirdPersonCameraCloseness() (+17 more)

### Community 33 - "GAME_MODE_NAMES cluster"

Cohesion: 0.16
Nodes (22): getQuality(), buildMaps(), canvasOf(), clamp01(), fbm(), makeBrickTexture(), makeCheckerTexture(), makeConcreteFloorMaps() (+14 more)

### Community 34 - "StageEnvironment cluster"

Cohesion: 0.10
Nodes (19): setLocalDowned(), isLocalDowned(), setLocalDownedFlag(), beginHoldAction(), resetHoldActions(), f, f, t (+11 more)

### Community 35 - "GlassPane cluster"

Cohesion: 0.15
Nodes (23): assignSlots(), assignTeamSlots(), layoutSlots(), MAX_VISIBLE_SLOTS, SEAT_ORDER, slotEntrySide(), SlotLayout, SlotMember (+15 more)

### Community 36 - "bunker cluster"

Cohesion: 0.16
Nodes (25): getLoadout(), getProfile(), createLobbyStatus(), backToLobby(), backToMainMenu(), cancelQuickMatch(), connect(), enterLobby() (+17 more)

### Community 37 - "matchmaking cluster"

Cohesion: 0.13
Nodes (24): applyQuality(), applyStoredQuality(), applySun(), FPS_KEY, getQualityName(), isBoolean(), isFpsShown(), isQualityName() (+16 more)

### Community 38 - "getQuality cluster"

Cohesion: 0.11
Nodes (25): AIR_ACCEL, airAccelerate(), applyFriction(), COYOTE_TIME, createLandingState(), GROUND_ACCEL_SPRINT, GROUND_ACCEL_WALK, GROUND_STOP_SPEED (+17 more)

### Community 39 - "third-person-camera cluster"

Cohesion: 0.17
Nodes (16): AudioPosition, ENEMY_STEP_PANNER_RANGE, ENEMY_STEP_RANGE, enemyStepVolume(), SoundBank, SoundCue, sounds, FIREARM_CATALOG (+8 more)

### Community 40 - "getSelectedMapKey cluster"

Cohesion: 0.10
Nodes (24): bone(), buildHand(), addBatmanGauntlet(), addHandDetails(), buildHand(), buildWeaponPalm(), areReviveHandsVisible(), buildArm() (+16 more)

### Community 41 - "setAvatarDowned cluster"

Cohesion: 0.12
Nodes (13): MenuStageMode, el(), MenuShell, MenuShellElement, msg, stage, MenuAction, MenuLayout (+5 more)

### Community 42 - "buildHand cluster"

Cohesion: 0.16
Nodes (22): aliveCounts(), bombView(), team(), buildRoundHudView(), emptyView(), ffaView(), formatClock(), getRoundHud() (+14 more)

### Community 43 - "animations cluster"

Cohesion: 0.13
Nodes (5): host(), makeHost(), Host, isWalkingOverDrop(), makeHost()

### Community 45 - "EnemyUserData cluster"

Cohesion: 0.15
Nodes (21): REVIVE_TIME_MS, setAvatarDowned(), expireStaleBombAction(), syncBombHoldAction(), bindDowned(), markDowned(), resetAll(), unmark() (+13 more)

### Community 46 - "host-modes.test cluster"

Cohesion: 0.12
Nodes (22): Applied, applyDip(), applyHitReaction(), applyRotation(), _axis, Channel, channel(), classify() (+14 more)

### Community 47 - "quality cluster"

Cohesion: 0.12
Nodes (14): buildEmblem(), closeDialog(), EMBLEM_IDS, EmblemId, EMBLEMS, EmblemShape, isEmblemId(), NAME_MAX (+6 more)

### Community 48 - "QualityName cluster"

Cohesion: 0.11
Nodes (17): EnemyRenderResources, FLASH_FRONT_GEO, FLASH_SIDE_GEO, HitZone, renderResources, getSpiderWebTexture(), AddHandsOptions, handDetails (+9 more)

### Community 49 - "spatial cluster"

Cohesion: 0.12
Nodes (15): defaultDeps, findMatch(), fail(), poll(), settle(), status(), MatchmakingStatus, QuickMatchPrefs (+7 more)

### Community 50 - "hit-reactions cluster"

Cohesion: 0.15
Nodes (6): hasTeam(), lobbyTeam(), MenuStage, MenuStageElement, placePlate(), webglLikelyAvailable()

### Community 51 - "currentLoadout cluster"

Cohesion: 0.16
Nodes (21): castImpactRay(), getImpactTargets(), glassTargets, spawnImpact(), DualPistol, mpRegisterHit(), mpReportShot(), castThroughGlass() (+13 more)

### Community 52 - "loadout-panel cluster"

Cohesion: 0.17
Nodes (14): MAP_KEYS, getSelectedMapKey(), setSelectedMap(), MapKey, getPrefs(), updatePrefs(), buildDialogPicker(), ChoicePickerElement (+6 more)

### Community 54 - "ui/hud cluster"

Cohesion: 0.17
Nodes (17): PingTarget, getAvatar(), getAvatarHitMeshes(), sendMultiplayerPing(), acceptPing(), clearPings(), direction, makeBar() (+9 more)

### Community 55 - "hasTeam cluster"

Cohesion: 0.15
Nodes (18): createLobbyLineup(), LineupStageFactory, lineupTeam(), placePlate(), createMemberPlate(), createOpenPlate(), createSilhouette(), PlateInfo (+10 more)

### Community 56 - "LineupMember cluster"

Cohesion: 0.14
Nodes (16): storeState, ar, FIREARM_CATEGORIES, FirearmCategory, FirearmEntry, baseByCategory, KIT_KEYS, KitDefinition (+8 more)

### Community 57 - "glass cluster"

Cohesion: 0.12
Nodes (14): coverMat, createArmorPickupMesh(), panelGeo, panelMat, plateGeo, ridgeGeo, ridgeMat, rimGeo (+6 more)

### Community 58 - "hands cluster"

Cohesion: 0.13
Nodes (21): addShard(), buildFragments(), createGlassPane(), damageGlass(), GLASS_GRAVITY, makeShardMaterial(), paneMat, panes (+13 more)

### Community 60 - "el cluster"

Cohesion: 0.11
Nodes (8): conn(), setup(), advance(), goLive(), join(), join(), conn(), setup()

### Community 61 - "enemies cluster"

Cohesion: 0.17
Nodes (20): bindMatchNavigation(), buildLoadoutPanel(), closeDialog(), closeLoadoutDialog(), Inspect, KIT_ICON_PATHS, LoadoutSlot, openLoadoutDialog() (+12 more)

### Community 62 - ".setLoadout cluster"

Cohesion: 0.16
Nodes (12): LoadoutWeaponPreviewElement, webglAvailable(), buildHeadshotIcon(), buildWeaponIcon(), camera, getRenderer(), scene, urls (+4 more)

### Community 63 - "package.json cluster"

Cohesion: 0.15
Nodes (16): _inverse, _offset, SpatialSource, camera, clearReviveMarkers(), createMarker(), disposeMarker(), draw() (+8 more)

### Community 64 - "tsconfig.json cluster"

Cohesion: 0.14
Nodes (15): getAvatarList(), getMpRound(), isFriendlyTeam(), getPings(), dot(), dpr, GameMinimapElement, getMinimap() (+7 more)

### Community 65 - "buildEnemyModel cluster"

Cohesion: 0.12
Nodes (19): QualityName, Keybind, KEYBIND_GROUPS, KeybindGroup, buildSettingsPanel(), CATEGORY_INFO, closeDialog(), FPS_INFO (+11 more)

### Community 66 - "GameState cluster"

Cohesion: 0.16
Nodes (13): LineupMember, BODY_CLASS, createMiniPlate(), FADE_MS, isTeamLobby(), lobbyLayout(), MenuStageFactory, MenuStageRenderer (+5 more)

### Community 68 - ".send cluster"

Cohesion: 0.19
Nodes (7): bindArrowNavigation(), buildKitIcon(), currentLoadout(), el(), LoadoutPanelElement, LoadoutSummaryElement, weapon()

### Community 69 - "Client cluster"

Cohesion: 0.10
Nodes (19): BUILDING_A, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDINGS, DoorSpec, DOWNTOWN_PITS (+11 more)

### Community 70 - "conn cluster"

Cohesion: 0.15
Nodes (3): SessionEvents, WeaponAction, ClientSession

### Community 71 - "main cluster"

Cohesion: 0.15
Nodes (12): buildEnvironment(), accent(), box(), buildEnvMap(), crate(), keep(), line(), mesh() (+4 more)

### Community 72 - "traversal-hands cluster"

Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, esModuleInterop, isolatedModules, lib, module, moduleResolution, noEmit (+11 more)

### Community 73 - "session-lifecycle.test cluster"

Cohesion: 0.15
Nodes (17): shatterGlassAt(), DOWNED_SPEED_MUL, getAvatarColliders(), accelerateToward(), applyLanding(), GROUND_FRICTION, SLIDE_MIN_SPEED_FRACTION, TERMINAL_VELOCITY (+9 more)

### Community 74 - "shooting.test cluster"

Cohesion: 0.15
Nodes (16): getViewAngles(), applyShotSpread(), computeThirdPersonShot(), euler, eyeScratch, FORWARD, getViewDirection(), liveShot (+8 more)

### Community 75 - "lineup-environment cluster"

Cohesion: 0.18
Nodes (6): Client, connectedClient(), MatchmakingDeps, CameraMode, NetMode, MatchPrefs

### Community 77 - "Session cluster"

Cohesion: 0.23
Nodes (14): FIREARM_KEYS, isKitKey(), DEFAULT_LOADOUT, defaultLoadoutForKit(), isFirearmKey(), isKitPrimary(), isSecondaryOption(), isValidLoadout() (+6 more)

### Community 78 - "revive-markers cluster"

Cohesion: 0.20
Nodes (9): BUNKER, BUNKER_INTERIOR, COURTYARD, COURTYARD_INTERIOR, FOUNDRY, FOUNDRY_INTERIOR, border(), lowWall() (+1 more)

### Community 79 - "audio cluster"

Cohesion: 0.15
Nodes (11): createRoom(), randomCode(), act(), enterLobby(), hooks, hud, lineupState, press() (+3 more)

### Community 81 - "lineup-slots cluster"

Cohesion: 0.16
Nodes (15): GlassPane, BuildingParts, BuildingSpec, BombSiteDef, GroundRect, MapStyle, MapTheme, PitDef (+7 more)

### Community 82 - "el cluster"

Cohesion: 0.21
Nodes (13): player, breathHintEl, forceScopeOff(), getScopeSway(), isScopedWeapon(), MaterialState, originalMaterialState, overlayEl (+5 more)

### Community 83 - "collision cluster"

Cohesion: 0.15
Nodes (15): areTraversalHandsVisible(), forward, gripPoint, HandPose, leftArm, leftHand, place(), plantedHandPose() (+7 more)

### Community 84 - "DOWNTOWN cluster"

Cohesion: 0.19
Nodes (12): LEFT_ROTATION, UP, brushed(), fabricWeave(), getWeaponMaterials(), paint(), roughness(), rowNoise (+4 more)

### Community 85 - "shell cluster"

Cohesion: 0.24
Nodes (13): f, canToggleViewMode(), getMatchCameraMode(), getViewMode(), isThirdPerson(), Listener, listeners, onViewModeChange() (+5 more)

### Community 86 - "ui/scope cluster"

Cohesion: 0.19
Nodes (9): renderer, animate(), clock, f, fpsEl, fpsSince, f, isMenuStageActive() (+1 more)

### Community 87 - "materials cluster"

Cohesion: 0.13
Nodes (3): MatchSearch, Session, Binding

### Community 88 - "LobbyState cluster"

Cohesion: 0.22
Nodes (13): audioCtx, clamp(), getNoiseBuffer(), GunshotOptions, outputNode(), playGunshot(), noise(), playNoise() (+5 more)

### Community 89 - "LOW_HEALTH_FRACTION cluster"

Cohesion: 0.20
Nodes (5): TeamId, Avatar, RosterEntry, SkinKey, PlayerProfile

### Community 90 - "session-host.test cluster"

Cohesion: 0.15
Nodes (9): getAvatarTeam(), isFriendly(), begin(), f, foe, Handler, makeSession(), me (+1 more)

### Community 92 - "loadout-preview cluster"

Cohesion: 0.19
Nodes (9): LampFixture, LAMPS, pointLights, setLampRing(), sun, fixtures, FOG_COLOR, SUN_DIR (+1 more)

### Community 93 - "armor-pickups cluster"

Cohesion: 0.40
Nodes (12): updateGlass(), updateCorpses(), isDeathCamComplete(), updateDeathSequence(), isLocalDead(), isRoundFrozen(), updateImpacts(), hideThirdPersonAvatar() (+4 more)

### Community 94 - "Avatar cluster"

Cohesion: 0.35
Nodes (3): el(), SettingsPanelElement, show()

### Community 95 - "lanUrls cluster"

Cohesion: 0.26
Nodes (10): buildTextures(), createEnemyMaterials(), EnemyMaterials, EnemyTextures, getTextures(), makeCanvas(), makeTexture(), smooth() (+2 more)

### Community 96 - "downed-pose cluster"

Cohesion: 0.24
Nodes (9): gunGroup, knifeViewmodel, models, requestedHand, toggleWeaponHand(), weaponHand, getWeaponHandSide(), toggleWeaponHandSide() (+1 more)

### Community 97 - "recoil cluster"

Cohesion: 0.25
Nodes (3): LobbyState, LobbyStatusElement, MatchCardInfo

### Community 98 - "weapon-icon cluster"

Cohesion: 0.20
Nodes (10): clearCorpses(), getCorpseDebug(), removeCorpse(), f, FakeMaterial, makeRig(), material(), Rig (+2 more)

### Community 99 - "catalog cluster"

Cohesion: 0.20
Nodes (11): aimToBodyFrame(), airJoint(), ensureAvatar(), expK(), getThirdPersonAvatarState(), setThirdPersonAvatarOpacity(), syncWeapon(), triggerLocalShot() (+3 more)

### Community 100 - "killEnemy cluster"

Cohesion: 0.25
Nodes (10): registerMenuHooks(), registerTabHandler(), ACTION_IDS, ensureLoaded(), multiplayerMenuActions(), MultiplayerModule, openMultiplayer(), prefetchMultiplayer() (+2 more)

### Community 101 - "armor-meter cluster"

Cohesion: 0.29
Nodes (9): eventKeyName(), getActiveShell(), isTypingTarget(), MENU_TABS, normalizeKey(), onKeyDown(), overlayHidden(), tabHandlers (+1 more)

### Community 102 - "dialog-picker cluster"

Cohesion: 0.25
Nodes (10): button(), clampInt(), defaultScoreFor(), input(), numInput(), renderCreate(), applyMode(), submit() (+2 more)

### Community 103 - "getCorpseDebug cluster"

Cohesion: 0.29
Nodes (4): SKIN_KEYS, SKINS, onStoreChange(), CharacterPanelElement

### Community 104 - ".oxlintrc.json cluster"

Cohesion: 0.40
Nodes (9): applyDownedPose(), applyRevivePose(), blendLeg(), blendQuat(), DOWNED_ROLL, eulerTmp, leanTorso(), lerpTo() (+1 more)

### Community 105 - "scripts cluster"

Cohesion: 0.40
Nodes (8): getRecoilKick(), getSpreadScale(), kickScale(), patternFor(), recordShot(), resetRecoil(), updateRecoil(), ViewAngles

### Community 106 - "ref_node_child_process cluster"

Cohesion: 0.27
Nodes (4): getHoldActionPrompt(), HoldActionPromptElement, HoldPromptState, HoldPromptTone

### Community 107 - "glass.test cluster"

Cohesion: 0.31
Nodes (7): buildEnemyModel(), add(), hAdd(), makeArm(), makeLeg(), collectMaterials(), createAvatar()

### Community 108 - "shell.test cluster"

Cohesion: 0.28
Nodes (8): leaveMultiplayer(), buildOverlays(), clearLobbyWidgets(), detachSession(), onStart(), removeOverlays(), teardown(), updateScoreBar()

### Community 109 - "constants cluster"

Cohesion: 0.33
Nodes (9): killEnemy(), boot(), localX(), shinPts(), makeBody(), makeJoint(), ownerBody(), syncCorpse() (+1 more)

### Community 110 - "HoldAction cluster"

Cohesion: 0.28
Nodes (7): DOWN, lookQuat(), _m, solveArm(), UP, _x, _y

### Community 111 - "fakeLocalStorage cluster"

Cohesion: 0.50
Nodes (7): consumeLoadoutUnlock(), isLoadoutPickerOpen(), isLoadoutWindowOpen(), openRespawnLoadout(), startLoadoutWindow(), stopLoadoutWindow(), tickLoadoutWindow()

### Community 112 - "ui/hud.test cluster"

Cohesion: 0.33
Nodes (7): PlayerUpdateResult, TraversalKind, bump(), smooth(), KINDS, traversalCameraOffset(), TraversalViewOffset

### Community 113 - "footsteps cluster"

Cohesion: 0.31
Nodes (5): ArmorMeterElement, flashArmorMeterBreak(), getMeter(), SEGMENTS, setArmorMeter()

### Community 114 - "HoldActionPromptElement cluster"

Cohesion: 0.32
Nodes (7): makeBuilding(), pushWall(), wallAlong(), segmentsBetween(), windowRanges(), pitRails(), rail()

### Community 115 - "dependencies cluster"

Cohesion: 0.32
Nodes (8): GameMode, PlayerInfo, RoundState, BombBinding, SessionOptions, SpectateBinding, RoundEventDetail, RoundHudInput

### Community 116 - "Runtime-generated textures cluster"

Cohesion: 0.25
Nodes (4): EnemyUserData, sampleTraversalPose(), Builder, KINDS

### Community 117 - "toggleWeaponHand cluster"

Cohesion: 0.29
Nodes (8): magHandWeight(), magPull(), poseArm(), poseArmor(), poseWeaponActions(), sampleKeyframes(), smooth(), solveGripArm()

### Community 118 - "icons cluster"

Cohesion: 0.25
Nodes (7): categories, correctness, ignorePatterns, plugins, rules, typescript/no-explicit-any, $schema

### Community 120 - "Five arenas cluster"

Cohesion: 0.38
Nodes (5): boot(), booted, calls, updateHandStyle(), initStore()

### Community 121 - "Web Components UI cluster"

Cohesion: 0.48
Nodes (5): LEG, angleDelta(), clamp1(), LegAngles, solveLeg()

### Community 122 - "conn cluster"

Cohesion: 0.60
Nodes (4): ENEMY_COUNT, HALF, MAP_SIZE, WALL_H

### Community 123 - "Private rooms cluster"

Cohesion: 0.40
Nodes (4): JUNGLE, JUNGLE_PROPS, JUNGLE_WALLS, PropDef

### Community 126 - "Vitest tests for new behavior and bug fixes cluster"

Cohesion: 0.33
Nodes (3): PanelModule, QualityModule, StoreModule

### Community 127 - "Audio files cluster"

Cohesion: 0.53
Nodes (3): knife, KNIFE_SLASH, KNIFE_STAB

### Community 128 - "Character models cluster"

Cohesion: 0.40
Nodes (3): DOWNTOWN, BUILDING_FOOTPRINTS, Rect

### Community 129 - "Community 129"

Cohesion: 0.50
Nodes (4): Runtime-generated textures, Procedural character and weapon models, Static game assets, Synthesized audio

### Community 131 - "Community 131"

Cohesion: 0.50
Nodes (3): Multiplayer networking, PeerJS signalling, Shooty multiplayer

### Community 132 - "Community 132"

Cohesion: 0.50
Nodes (4): Five arenas, First- and third-person cameras, Shooty, Solo arena combat

### Community 133 - "Community 133"

Cohesion: 0.67
Nodes (3): Web Components UI, Game HUD, scope, menu and FPS counter, Shooty HTML game shell

## Knowledge Gaps

- **20 isolated node(s):** `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio`, `PeerJS signalling`, `Shooty multiplayer` (+15 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1062 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **24 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `glass cluster` to `bomb-sites cluster`, `armor-plate cluster`, `Host cluster`, `setLampRing cluster`, `clearImpacts cluster`, `getWorldFirearmModel cluster`, `toListenerSpace cluster`, `shatterGlassAt cluster`, `Community 136`, `enemy cluster`, `lineup cluster`, `raycaster cluster`, `addHands cluster`, `raycaster cluster`, `CAMERA_MODES cluster`, `audio.test cluster`, `.constructor cluster`, `enemies cluster`, `REVIVE_TIME_MS cluster`, `.clear cluster`, `bomb cluster`, `updateGlass cluster`, `getAvatarList cluster`, `corpses cluster`, `player cluster`, `client cluster`, `GAME_MODE_NAMES cluster`, `StageEnvironment cluster`, `GlassPane cluster`, `matchmaking cluster`, `getSelectedMapKey cluster`, `host-modes.test cluster`, `QualityName cluster`, `currentLoadout cluster`, `ui/hud cluster`, `hands cluster`, `.setLoadout cluster`, `package.json cluster`, `main cluster`, `session-lifecycle.test cluster`, `shooting.test cluster`, `el cluster`, `collision cluster`, `DOWNTOWN cluster`, `shell cluster`, `ui/scope cluster`, `loadout-preview cluster`, `lanUrls cluster`, `downed-pose cluster`, `weapon-icon cluster`, `.oxlintrc.json cluster`, `HoldAction cluster`, `Runtime-generated textures cluster`, `Multiplayer networking cluster`, `Lobby loadouts and spawn inventory cluster`?**
  _High betweenness centrality (0.125) - this node is a cross-community bridge._
- **What connects `Runtime-generated textures`, `Procedural character and weapon models`, `Synthesized audio` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `bomb-sites cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.05664556962025316 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `bomb-sites cluster` to `Character models cluster`, `finishWeaponHandSwitch cluster`, `Host cluster`, `setLampRing cluster`, `clearImpacts cluster`, `CameraMode cluster`, `toListenerSpace cluster`, `shatterGlassAt cluster`, `Community 136`, `enemy cluster`, `lineup cluster`, `raycaster cluster`, `impacts cluster`, `addHands cluster`, `audio.test cluster`, `EnemyUserData cluster`, `armor-viewmodel cluster`, `enemies cluster`, `pickSpawn cluster`, `REVIVE_TIME_MS cluster`, `updateGlass cluster`, `hideArmorViewmodel cluster`, `getAvatarList cluster`, `player cluster`, `client cluster`, `GAME_MODE_NAMES cluster`, `StageEnvironment cluster`, `GlassPane cluster`, `matchmaking cluster`, `getQuality cluster`, `third-person-camera cluster`, `setAvatarDowned cluster`, `buildHand cluster`, `EnemyUserData cluster`, `host-modes.test cluster`, `quality cluster`, `QualityName cluster`, `spatial cluster`, `loadout-panel cluster`, `ui/hud cluster`, `hasTeam cluster`, `LineupMember cluster`, `glass cluster`, `package.json cluster`, `tsconfig.json cluster`, `GameState cluster`, `shooting.test cluster`, `Session cluster`, `revive-markers cluster`, `audio cluster`, `el cluster`, `shell cluster`, `ui/scope cluster`, `session-host.test cluster`, `loadout-preview cluster`, `downed-pose cluster`, `weapon-icon cluster`, `scripts cluster`, `ref_node_child_process cluster`, `HoldAction cluster`, `fakeLocalStorage cluster`, `ui/hud.test cluster`, `Runtime-generated textures cluster`, `Multiplayer networking cluster`, `Five arenas cluster`, `Web Components UI cluster`, `conn cluster`, `Private rooms cluster`, `Lobby loadouts and spawn inventory cluster`, `Vitest tests for new behavior and bug fixes cluster`, `Audio files cluster`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Should `finishWeaponHandSwitch cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.05225576111652061 - nodes in this community are weakly interconnected._
- **Why does `TeamId` connect `LOW_HEALTH_FRACTION cluster` to `bomb-sites cluster`, `finishWeaponHandSwitch cluster`, `enemy cluster`, `lineup cluster`, `impacts cluster`, `raycaster cluster`, `BOMB_ROUNDS cluster`, `EnemyUserData cluster`, `armor-viewmodel cluster`, `.constructor cluster`, `enemies cluster`, `getAvatarList cluster`, `player cluster`, `GlassPane cluster`, `buildHand cluster`, `animations cluster`, `player-card cluster`, `hasTeam cluster`, `emitter cluster`, `GameState cluster`, `conn cluster`, `lineup-environment cluster`, `ref_bun cluster`, `maps/definitions cluster`, `materials cluster`, `armIK cluster`, `dependencies cluster`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `armor-plate cluster` be split into smaller, more focused modules?**
  _Cohesion score 0.04375 - nodes in this community are weakly interconnected._
