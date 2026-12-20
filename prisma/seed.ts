import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

const LOCAL_EMAIL = "local@parts.studio";
const LOCAL_PASSWORD = "localdev123";

function lexicalDoc(paragraphs: string[]) {
  return {
    root: {
      children: paragraphs.map((text) => ({
        children: [
          {
            detail: 0,
            format: 0,
            mode: "normal",
            style: "",
            text,
            type: "text",
            version: 1,
          },
        ],
        direction: "ltr",
        format: "",
        indent: 0,
        type: "paragraph",
        version: 1,
      })),
      direction: "ltr",
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  };
}

function impressionNode(
  id: string,
  type: "emotion" | "thought" | "sensation" | "behavior" | "other",
  label: string,
  position: { x: number; y: number }
) {
  return {
    id,
    type,
    position,
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 12,
    },
    data: { label },
  };
}

async function main() {
  console.log("Seeding local demo data...");

  // Wipe prior seed user + related rows so re-seed is idempotent
  const existing = await prisma.user.findUnique({ where: { email: LOCAL_EMAIL } });
  if (existing) {
    await prisma.mapShare.deleteMany({
      where: {
        OR: [{ ownerUserId: existing.id }, { sharedWithUserId: existing.id }],
      },
    });
    await prisma.asset.deleteMany({ where: { userId: existing.id } });
    await prisma.session.deleteMany({ where: { userId: existing.id } });
    await prisma.edge.deleteMany({ where: { userId: existing.id } });
    await prisma.node.deleteMany({ where: { userId: existing.id } });
    await prisma.userKey.deleteMany({ where: { userId: existing.id } });
    await prisma.impression.deleteMany({ where: { userId: existing.id } });
    await prisma.journalEntry.deleteMany({ where: { userId: existing.id } });
    await prisma.conflict.deleteMany({ where: { userId: existing.id } });
    await prisma.part.deleteMany({ where: { userId: existing.id } });
    await prisma.map.deleteMany({ where: { userId: existing.id } });
    await prisma.tag.deleteMany({ where: { userId: existing.id } });
    await prisma.account.deleteMany({ where: { userId: existing.id } });
    await prisma.user.delete({ where: { id: existing.id } });
  }

  const passwordHash = await hash(LOCAL_PASSWORD, 10);
  const user = await prisma.user.create({
    data: {
      email: LOCAL_EMAIL,
      name: "Local Dev",
      emailVerified: true,
      passwordHash,
    },
  });

  const criticId = "part-inner-critic";
  const protectorId = "part-protector";
  const exileId = "part-young-exile";
  const tensionId = "tension-critic-protector";

  // Impressions live inside part data (not as standalone canvas nodes),
  // matching how the app stores nested observations.
  const criticEmotion = impressionNode(
    "imp-critic-anxious",
    "emotion",
    "anxious",
    { x: 0, y: 0 }
  );
  const criticThought = impressionNode(
    "imp-critic-should",
    "thought",
    "I should have done better",
    { x: 0, y: 0 }
  );
  const protectorBehavior = impressionNode(
    "imp-protector-busy",
    "behavior",
    "staying busy",
    { x: 0, y: 0 }
  );
  const exileSensation = impressionNode(
    "imp-exile-tight-chest",
    "sensation",
    "tight chest",
    { x: 0, y: 0 }
  );

  const criticNode = {
    id: criticId,
    type: "part",
    position: { x: 80, y: 80 },
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 25,
      textAlign: "right",
      zIndex: -1,
    },
    data: {
      type: "partData",
      label: "Inner Critic",
      name: "Inner Critic",
      partType: "manager",
      age: 32,
      gender: "",
      scratchpad: "Keeps standards high so nothing falls apart.",
      needs: ["competence", "control"],
      fears: ["looking foolish", "being rejected"],
      insights: ["Often loud before a deadline"],
      Emotions: [criticEmotion],
      Thoughts: [criticThought],
      Sensations: [],
      Behaviors: [],
      Others: [],
      customImpressionBuckets: {},
    },
  };

  const protectorNode = {
    id: protectorId,
    type: "part",
    position: { x: 620, y: 80 },
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 25,
      textAlign: "right",
      zIndex: -1,
    },
    data: {
      type: "partData",
      label: "Busy Protector",
      name: "Busy Protector",
      partType: "firefighter",
      age: 28,
      gender: "",
      scratchpad: "Fills the calendar so hard feelings stay far away.",
      needs: ["relief", "distraction"],
      fears: ["feeling the exile's pain"],
      insights: [],
      Emotions: [],
      Thoughts: [],
      Sensations: [],
      Behaviors: [protectorBehavior],
      Others: [],
      customImpressionBuckets: {},
    },
  };

  const exileNode = {
    id: exileId,
    type: "part",
    position: { x: 350, y: 420 },
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 25,
      textAlign: "right",
      zIndex: -1,
    },
    data: {
      type: "partData",
      label: "Young Exile",
      name: "Young Exile",
      partType: "exile",
      age: 8,
      gender: "",
      scratchpad: "Carries the old fear of being left out.",
      needs: ["comfort", "to be seen"],
      fears: ["abandonment"],
      insights: [],
      Emotions: [],
      Thoughts: [],
      Sensations: [exileSensation],
      Behaviors: [],
      Others: [],
      customImpressionBuckets: {},
    },
  };

  const tensionNode = {
    id: tensionId,
    type: "tension",
    position: { x: 360, y: 240 },
    style: {
      backgroundColor: "transparent",
      border: "none",
      borderRadius: 26,
      textAlign: "right",
    },
    data: {
      type: "tensionData",
      label: "Push / Pull",
      relationshipType: "tension",
      connectedNodes: [
        {
          part: criticNode,
          tensionDescription: "Critic pushes for more productivity",
        },
        {
          part: protectorNode,
          tensionDescription: "Protector numbs with busywork",
        },
      ],
    },
  };

  const nodes = [criticNode, protectorNode, exileNode, tensionNode];

  const edges = [
    {
      id: "e-critic-tension",
      source: criticId,
      target: tensionId,
      type: "default",
    },
    {
      id: "e-protector-tension",
      source: protectorId,
      target: tensionId,
      type: "default",
    },
  ];

  const sidebarImpressions = {
    emotion: {
      "side-anxious": { id: "side-anxious", label: "anxious", type: "emotion" },
      "side-shame": { id: "side-shame", label: "shame", type: "emotion" },
    },
    thought: {
      "side-should": {
        id: "side-should",
        label: "I should have done better",
        type: "thought",
      },
    },
    sensation: {
      "side-tight": {
        id: "side-tight",
        label: "tight chest",
        type: "sensation",
      },
    },
    behavior: {
      "side-busy": {
        id: "side-busy",
        label: "staying busy",
        type: "behavior",
      },
    },
    other: {},
    _metadata: {
      workspaceBgColor: undefined,
      activeTheme: undefined,
    },
  };

  const map = await prisma.map.create({
    data: {
      userId: user.id,
      title: "Sample IFS Map — Critic & Protector",
      isSample: true,
      nodes,
      edges,
      sidebarImpressions,
    },
  });

  const tagFocus = await prisma.tag.create({
    data: { userId: user.id, label: "focus" },
  });
  const tagSelfEnergy = await prisma.tag.create({
    data: { userId: user.id, label: "self-energy" },
  });

  const criticPart = await prisma.part.create({
    data: {
      id: criticId,
      userId: user.id,
      title: "Inner Critic",
      name: "Inner Critic",
      partType: "manager",
      age: 32,
      needs: ["competence", "control"],
      fears: ["looking foolish", "being rejected"],
      scratchpad: "Keeps standards high so nothing falls apart.",
      customImpressionBuckets: {},
    },
  });

  const protectorPart = await prisma.part.create({
    data: {
      id: protectorId,
      userId: user.id,
      title: "Busy Protector",
      name: "Busy Protector",
      partType: "firefighter",
      age: 28,
      needs: ["relief", "distraction"],
      fears: ["feeling the exile's pain"],
      scratchpad: "Fills the calendar so hard feelings stay far away.",
      customImpressionBuckets: {},
    },
  });

  const exilePart = await prisma.part.create({
    data: {
      id: exileId,
      userId: user.id,
      title: "Young Exile",
      name: "Young Exile",
      partType: "exile",
      age: 8,
      needs: ["comfort", "to be seen"],
      fears: ["abandonment"],
      scratchpad: "Carries the old fear of being left out.",
      customImpressionBuckets: {},
    },
  });

  const conflict = await prisma.conflict.create({
    data: {
      userId: user.id,
      title: "Deadline spiral",
      journal:
        "Critic ramps up before shipping; Protector floods the day with busywork so the exile stays buried.",
      partIds: [criticPart.id, protectorPart.id, exilePart.id],
      tags: {
        connect: [{ id: tagFocus.id }, { id: tagSelfEnergy.id }],
      },
    },
  });

  const sessionNotes = lexicalDoc([
    "Checked in with the Inner Critic before opening Slack.",
    "Noticed anxiety in the chest, then a rush to tidy the task list.",
    "Asked the Busy Protector what it was afraid would happen if we slowed down.",
  ]);

  await prisma.journalEntry.create({
    data: {
      userId: user.id,
      title: "Morning check-in",
      contentJson: sessionNotes,
      contentText:
        "Checked in with the Inner Critic before opening Slack. Noticed anxiety in the chest, then a rush to tidy the task list. Asked the Busy Protector what it was afraid would happen if we slowed down.",
      contentVersion: 1,
      journalType: "normal",
      speakers: ["self", criticPart.id],
      conflictId: conflict.id,
      tags: { connect: [{ id: tagFocus.id }] },
    },
  });

  await prisma.journalEntry.create({
    data: {
      userId: user.id,
      title: "Talking with the exile",
      contentJson: lexicalDoc([
        "Young Exile said: I just don't want to be left alone again.",
        "Self: I'm here. We can go slowly.",
      ]),
      contentText:
        "Young Exile said: I just don't want to be left alone again. Self: I'm here. We can go slowly.",
      contentVersion: 1,
      journalType: "normal",
      speakers: ["self", exilePart.id],
      partId: exilePart.id,
      nodeId: exileId,
      tags: { connect: [{ id: tagSelfEnergy.id }] },
    },
  });

  await prisma.journalEntry.create({
    data: {
      userId: user.id,
      title: "Critic / Protector thread",
      contentJson: [
        { speaker: "self", text: "What's the tension between you two today?" },
        {
          speaker: criticId,
          text: "If we don't push, nothing ships and we look careless.",
        },
        {
          speaker: protectorId,
          text: "If we feel everything, we'll freeze. Better to stay moving.",
        },
      ],
      contentText:
        "What's the tension between you two today? If we don't push, nothing ships and we look careless. If we feel everything, we'll freeze. Better to stay moving.",
      contentVersion: 1,
      journalType: "textThread",
      speakers: ["self", criticId, protectorId],
      conflictId: conflict.id,
      nodeId: tensionId,
    },
  });

  await prisma.impression.createMany({
    data: [
      {
        userId: user.id,
        label: "anxious",
        type: "emotion",
        isNode: true,
        nodeId: criticEmotion.id,
        partId: criticPart.id,
      },
      {
        userId: user.id,
        label: "I should have done better",
        type: "thought",
        isNode: true,
        nodeId: criticThought.id,
        partId: criticPart.id,
      },
      {
        userId: user.id,
        label: "staying busy",
        type: "behavior",
        isNode: true,
        nodeId: protectorBehavior.id,
        partId: protectorPart.id,
      },
      {
        userId: user.id,
        label: "tight chest",
        type: "sensation",
        isNode: true,
        nodeId: exileSensation.id,
        partId: exilePart.id,
      },
      {
        userId: user.id,
        label: "shame",
        type: "emotion",
        isNode: false,
        scratchpad: "Sidebar-only impression for local testing",
      },
    ],
  });

  console.log("Seed complete.");
  console.log(`  Email:    ${LOCAL_EMAIL}`);
  console.log(`  Password: ${LOCAL_PASSWORD}`);
  console.log(`  Map id:   ${map.id}`);
  console.log(`  Map:      ${map.title}`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
