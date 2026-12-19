/**
 * LE CODE D'UNE REQUÊTE, DANS PLUSIEURS LANGAGES (19/12/2026) : le bouton
 * « Obtenir le code » du testeur, comme celui de l'explorateur de Meta.
 *
 * Langages demandés par le user : cURL, Node.js, Java, Dart et PHP. La clé
 * se lit toujours dans la variable d'environnement ALANYA_API_KEY.
 */

export type Langage = "curl" | "node" | "java" | "dart" | "php"

export const LANGAGES: { id: Langage; titre: string }[] = [
  { id: "curl", titre: "cURL" },
  { id: "node", titre: "Node.js" },
  { id: "java", titre: "Java" },
  { id: "dart", titre: "Dart" },
  { id: "php", titre: "PHP" },
]

const BASE = "https://api.alanya.cloud/api/v1/"

/** Le corps joliment indenté s'il est du JSON, tel qu'écrit sinon. */
function joli(corps: string): string {
  try {
    return JSON.stringify(JSON.parse(corps), null, 2)
  } catch {
    return corps
  }
}

const indenter = (texte: string, n: number) => texte.split("\n").join("\n" + " ".repeat(n))

/** `route` : messages, media… `corps` : le JSON (sauf media). `fichier` : le nom du fichier à téléverser. */
export function genererCode(langage: Langage, route: string, corps: string, fichier: string): string {
  const url = BASE + route
  const json = joli(corps)
  const media = route === "media"

  switch (langage) {
    case "curl":
      return media
        ? `curl -X POST ${url} \\\n  -H "X-Api-Key: $ALANYA_API_KEY" \\\n  -F "messaging_product=alanya" \\\n  -F "file=@${fichier}"`
        : `curl -X POST ${url} \\\n  -H "X-Api-Key: $ALANYA_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${json.replace(/'/g, "'\\''")}'`

    case "node":
      return media
        ? `// Node.js 20 ou plus
import { openAsBlob } from "node:fs";

const form = new FormData();
form.append("messaging_product", "alanya");
form.append("file", await openAsBlob("${fichier}"), "${fichier}");

const reponse = await fetch("${url}", {
  method: "POST",
  headers: { "X-Api-Key": process.env.ALANYA_API_KEY },
  body: form,
});

console.log(reponse.status, await reponse.json());`
        : `// Node.js 18 ou plus
const reponse = await fetch("${url}", {
  method: "POST",
  headers: {
    "X-Api-Key": process.env.ALANYA_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${indenter(json, 2)}),
});

console.log(reponse.status, await reponse.json());`

    case "java":
      return media
        ? `// Java 11 ou plus
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

public class TeleverserFichier {
  public static void main(String[] args) throws Exception {
    String limite = UUID.randomUUID().toString();
    Path fichier = Path.of("${fichier}");
    byte[] debut = ("--" + limite + "\\r\\n"
        + "Content-Disposition: form-data; name=\\"messaging_product\\"\\r\\n\\r\\nalanya\\r\\n"
        + "--" + limite + "\\r\\n"
        + "Content-Disposition: form-data; name=\\"file\\"; filename=\\"" + fichier.getFileName() + "\\"\\r\\n"
        + "Content-Type: " + Files.probeContentType(fichier) + "\\r\\n\\r\\n").getBytes();
    byte[] fin = ("\\r\\n--" + limite + "--\\r\\n").getBytes();

    HttpRequest requete = HttpRequest.newBuilder(URI.create("${url}"))
        .header("X-Api-Key", System.getenv("ALANYA_API_KEY"))
        .header("Content-Type", "multipart/form-data; boundary=" + limite)
        .POST(HttpRequest.BodyPublishers.concat(
            HttpRequest.BodyPublishers.ofByteArray(debut),
            HttpRequest.BodyPublishers.ofFile(fichier),
            HttpRequest.BodyPublishers.ofByteArray(fin)))
        .build();

    HttpResponse<String> reponse = HttpClient.newHttpClient()
        .send(requete, HttpResponse.BodyHandlers.ofString());
    System.out.println(reponse.statusCode() + " " + reponse.body());
  }
}`
        : `// Java 15 ou plus
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

public class EnvoyerRequete {
  public static void main(String[] args) throws Exception {
    String corps = """
        ${indenter(json.replace(/\\/g, "\\\\"), 8)}
        """;

    HttpRequest requete = HttpRequest.newBuilder(URI.create("${url}"))
        .header("X-Api-Key", System.getenv("ALANYA_API_KEY"))
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(corps))
        .build();

    HttpResponse<String> reponse = HttpClient.newHttpClient()
        .send(requete, HttpResponse.BodyHandlers.ofString());
    System.out.println(reponse.statusCode() + " " + reponse.body());
  }
}`

    case "dart":
      return media
        ? `// pubspec.yaml : dependencies: http: ^1.2.0
import 'dart:io';
import 'package:http/http.dart' as http;

Future<void> main() async {
  final requete = http.MultipartRequest('POST', Uri.parse('${url}'))
    ..headers['X-Api-Key'] = Platform.environment['ALANYA_API_KEY']!
    ..fields['messaging_product'] = 'alanya'
    ..files.add(await http.MultipartFile.fromPath('file', '${fichier}'));

  final reponse = await http.Response.fromStream(await requete.send());
  print('\${reponse.statusCode} \${reponse.body}');
}`
        : `// pubspec.yaml : dependencies: http: ^1.2.0
import 'dart:io';
import 'package:http/http.dart' as http;

Future<void> main() async {
  const corps = r'''
${json}
''';

  final reponse = await http.post(
    Uri.parse('${url}'),
    headers: {
      'X-Api-Key': Platform.environment['ALANYA_API_KEY']!,
      'Content-Type': 'application/json',
    },
    body: corps,
  );
  print('\${reponse.statusCode} \${reponse.body}');
}`

    case "php":
      return media
        ? `<?php
$requete = curl_init('${url}');
curl_setopt_array($requete, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['X-Api-Key: ' . getenv('ALANYA_API_KEY')],
    CURLOPT_POSTFIELDS => [
        'messaging_product' => 'alanya',
        'file' => new CURLFile('${fichier}'),
    ],
]);

$reponse = curl_exec($requete);
echo curl_getinfo($requete, CURLINFO_HTTP_CODE) . ' ' . $reponse;`
        : `<?php
$corps = <<<'JSON'
${json}
JSON;

$requete = curl_init('${url}');
curl_setopt_array($requete, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'X-Api-Key: ' . getenv('ALANYA_API_KEY'),
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => $corps,
]);

$reponse = curl_exec($requete);
echo curl_getinfo($requete, CURLINFO_HTTP_CODE) . ' ' . $reponse;`
  }
}
