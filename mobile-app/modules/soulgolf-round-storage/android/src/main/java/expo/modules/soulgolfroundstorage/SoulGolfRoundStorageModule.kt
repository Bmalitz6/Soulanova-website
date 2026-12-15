package expo.modules.soulgolfroundstorage

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private const val KEY_ALIAS = "soulanova.soulgolf.round-storage.v1"
private const val FORMAT_VERSION: Byte = 1
private const val IV_BYTES = 12
private const val TAG_BYTES = 16
private const val MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024

class SoulGolfRoundStorageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SoulGolfRoundStorage")

    AsyncFunction("readSnapshot") { memberScope: String ->
      synchronized(storageLock) { readSnapshot(memberScope) }
    }

    AsyncFunction("replaceSnapshot") { memberScope: String, expected: String?, next: String ->
      synchronized(storageLock) {
        if (readSnapshot(memberScope) != expected) {
          return@synchronized false
        }

        val plaintext = next.toByteArray(Charsets.UTF_8)
        require(plaintext.size <= MAX_SNAPSHOT_BYTES) { "Encrypted score storage is full." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, scoreKey(create = true))
        cipher.updateAAD(memberScope.toByteArray(Charsets.UTF_8))
        check(cipher.iv.size == IV_BYTES)
        val encrypted = cipher.doFinal(plaintext)
        val file = memberFile(memberScope)
        val stream = file.startWrite()
        try {
          stream.write(FORMAT_VERSION.toInt())
          stream.write(cipher.iv)
          stream.write(encrypted)
          file.finishWrite(stream)
        } catch (error: Exception) {
          file.failWrite(stream)
          throw error
        }
        check(readSnapshot(memberScope) == next) { "Encrypted score readback failed." }
        true
      }
    }
  }

  private fun memberFile(memberScope: String): AtomicFile {
    val canonical = UUID.fromString(memberScope).toString()
    require(canonical.equals(memberScope, ignoreCase = true)) { "Invalid score account." }
    val context = checkNotNull(appContext.reactContext)
    return AtomicFile(File(context.noBackupFilesDir, "soulgolf-rounds-v1/$canonical.bin"))
  }

  private fun readSnapshot(memberScope: String): String? {
    val file = memberFile(memberScope)
    val record = try {
      file.readFully()
    } catch (error: FileNotFoundException) {
      if (file.baseFile.exists() || File(file.baseFile.path + ".bak").exists()) throw error
      return null
    }
    check(record.size in (1 + IV_BYTES + TAG_BYTES)..(1 + IV_BYTES + TAG_BYTES + MAX_SNAPSHOT_BYTES))
    check(record.first() == FORMAT_VERSION)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      Cipher.DECRYPT_MODE,
      scoreKey(create = false),
      GCMParameterSpec(TAG_BYTES * 8, record, 1, IV_BYTES)
    )
    cipher.updateAAD(memberScope.toByteArray(Charsets.UTF_8))
    return cipher.doFinal(record, 1 + IV_BYTES, record.size - 1 - IV_BYTES).toString(Charsets.UTF_8)
  }

  private fun scoreKey(create: Boolean): SecretKey {
    val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val existing = keystore.getKey(KEY_ALIAS, null)
    if (existing != null) return existing as SecretKey
    check(create) { "Encrypted score storage key is unavailable." }
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(spec)
      generateKey()
    }
  }

  private companion object {
    val storageLock = Any()
  }
}
