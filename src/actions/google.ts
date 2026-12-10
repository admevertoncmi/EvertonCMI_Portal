"use server"

export type ArquivoDrive = { url: string; nome: string }

/**
 * Busca os arquivos dentro de uma pasta do Google Drive (entrando nas subpastas),
 * com o nome de cada um. O nome leva a subpasta na frente ("Capas / arquivo.png"),
 * para dar para ver de onde veio cada arquivo quando a pasta tem mais de uma demanda.
 * @param folderId O ID da pasta no Drive
 */
export async function getDriveFolderItems(folderId: string, prefixo = ''): Promise<ArquivoDrive[]> {
  const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
  if (!API_KEY) {
    console.error("GOOGLE_API_KEY não configurada");
    return [];
  }

  try {
    // Filtramos para pegar apenas arquivos que não foram excluídos
    const query = `'${folderId}' in parents and trashed = false`;
    const fields = "files(id, name, mimeType, webViewLink, thumbnailLink)";
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&key=${API_KEY}&fields=${encodeURIComponent(fields)}&orderBy=name`;

    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      const err = await response.text();
      console.error("Erro na API do Google Drive:", err);
      return [];
    }

    const data = await response.json();
    let todos: ArquivoDrive[] = [];

    for (const file of data.files || []) {
      if (file.mimeType === 'application/vnd.google-apps.folder') {
        todos = todos.concat(await getDriveFolderItems(file.id, `${prefixo}${file.name} / `));
      } else {
        todos.push({ url: `https://drive.google.com/file/d/${file.id}/view`, nome: `${prefixo}${file.name}` });
      }
    }

    return todos;
  } catch (error) {
    console.error("Falha ao buscar arquivos da pasta:", error);
    return [];
  }
}

/** Só os links dos arquivos da pasta (mesma ordem de getDriveFolderItems). */
export async function getDriveFolderFiles(folderId: string): Promise<string[]> {
  return (await getDriveFolderItems(folderId)).map(a => a.url);
}
