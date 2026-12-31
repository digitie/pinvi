// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)

package org.kortravel.google

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialProviderConfigurationException
import androidx.credentials.exceptions.ClearCredentialUnsupportedException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnsupportedException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class KTGoogleSignInModule : Module() {
  // 모든 접근은 메인 큐에서만 수행한다. 중복 버튼 입력으로 선택 창을 겹치지 않는다.
  private var signingIn = false

  override fun definition() = ModuleDefinition {
    Name("KTGoogleSignIn")

    AsyncFunction("signIn") { clientId: String, nonce: String, promise: Promise ->
      appContext.mainQueue.launch {
        val activity = appContext.currentActivity
        if (signingIn) {
          promise.reject("CANCELLED", "Google 로그인이 이미 진행 중입니다.", null)
          return@launch
        }
        if (activity == null || activity.isFinishing || activity.isDestroyed) {
          promise.unavailable()
          return@launch
        }
        signingIn = true
        try {
          require(clientId.isNotBlank() && nonce.isNotBlank())
          val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
          val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
          val credential = CredentialManager.create(activity).getCredential(activity, request).credential
          require(credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
          val credentialValue = GoogleIdTokenCredential.createFrom(credential.data).idToken
          require(credentialValue.isNotBlank())
          promise.resolve(credentialValue)
        } catch (error: Exception) {
          promise.rejectSafely(error)
        } finally {
          signingIn = false
        }
      }
    }

    AsyncFunction("clear") { promise: Promise ->
      appContext.mainQueue.launch {
        val context = appContext.reactContext
        if (context == null) {
          promise.unavailable()
          return@launch
        }
        try {
          CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
          promise.resolve()
        } catch (error: Exception) {
          promise.rejectSafely(error)
        }
      }
    }
  }

  private fun Promise.unavailable() =
    reject("UNAVAILABLE", "이 기기에서 지금 Google 로그인을 사용할 수 없습니다.", null)

  // 공급자의 예외 메시지와 원인에는 계정 정보가 포함될 수 있다.
  private fun Promise.rejectSafely(error: Exception) {
    when (error) {
      is GetCredentialCancellationException, is CancellationException ->
        reject("CANCELLED", "Google 로그인 요청이 취소되었습니다.", null)
      is NoCredentialException,
      is GetCredentialProviderConfigurationException,
      is GetCredentialUnsupportedException,
      is ClearCredentialProviderConfigurationException,
      is ClearCredentialUnsupportedException -> unavailable()
      else -> reject("FAILED", "Google 계정 요청을 처리하지 못했습니다.", null)
    }
  }
}
