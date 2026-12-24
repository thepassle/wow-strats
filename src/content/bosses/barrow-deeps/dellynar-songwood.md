---
name: Del’lynar Songwood
dungeon: barrow-deeps
order: 6
image: ../../../assets/barrow-deeps/dellynar.png
imageAlt: Raid setup for Del'lynar, with north and south groups around the boss
summary:
  - { role: all, text: "Two groups: north and south of the boss" }
  - { role: all, text: "Arcane Orb: watch the target side; the tank runs behind that group" }
  - { role: tank, text: "Swap tanks: the orb alternates between north and south" }
  - { role: all, text: "After every orb, the mages jump: reposition into north/south groups" }
  - { role: all, text: "Runic Tempest: step outside your group for 12 seconds" }
  - { role: tank, text: "After the second orb: tank Del'lynar in the center of the room" }
  - { role: all, text: "At 10%, he teleports away: the fight ends" }
  - { role: gtfo, text: "Runic Tempest: step outside the group for 12 seconds to avoid hitting allies" }
abilities:
  - names: [Arcane Orb, Arcane Orbs, orb, orbs]
    description: "An orb with four stacks that deals AoE damage; each player in its path removes a stack. It leaves a debuff that increases arcane damage taken."
  - names: [Runic Tempest]
    description: "A 12-second debuff that deals AoE damage to nearby players; step outside your group."
videos:
  - { label: Strats, url: "https://youtu.be/7lNLsFroJCU?si=JvCkakakneVV_41-&t=181" }
  - { label: Example, url: "https://www.youtube.com/watch?v=v6IJrTGxgys", note: "Watch this short 1m 55s example; it explains the mechanic clearly" }
---

- This boss looks complex, but is straightforward once you know the sequence; it mainly requires careful repositioning.

- Throughout the fight, four Arcane Mages teleport to random players and cast an AoE spell. They are mainly disruptive because they force frequent repositioning.
  - **You cannot kill them, so move out of their range and otherwise ignore them.**

- This encounter is a **dance** back and forth, like ping-pong.
  - Divide the raid into two groups on opposite sides of the boss. Maintain a north group and a south group.
  - **ARCANE ORB:** Del'lynar periodically casts **Arcane Orb** toward either north or south. Watch which side he targets.
    - When the orb targets your side, the tank runs behind that group, out of the group's range and as far away as time allows. The orb deals heavy AoE damage.
    - The orb has **4 stacks**. It loses one stack for each player it passes through on the way to its target. If it does not pass through the group, it keeps all 4 stacks and deals excessive damage to the target and potentially the group.
  - After each Arcane Orb, the four mages jump to new positions. The raid must move out of range of the mages. **REPOSITION!**
    - Move the tank out of range of the mages, and **everyone returns to the north or south group around the boss**, because another Arcane Orb is coming.
    - **This is the main mechanic: the pattern repeats north and south.**
    - **SWAP TANKS:** if the first orb goes north, the south tank takes the next orb, so the orb pattern and incoming arcane damage debuff are split between the groups.

- **Runic Tempest:** A random player receives this 12-second debuff and deals AoE damage to nearby allies. Step outside your group's range for the duration.

- **After the second orb:** Del'lynar teleports to one side of the room with the four mages. Run as quickly as possible to the opposite side.
  - **Always tank Del'lynar in the center of the room.** His chosen wall is random, and if you do not have enough time to reach the opposite side, the raid will wipe.

- **10%:** The boss teleports away at 10%; the encounter ends.
